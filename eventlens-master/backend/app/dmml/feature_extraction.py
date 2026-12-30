"""
Facial Feature Extraction & Unified Vision Pipeline for EventLens.

Priority order for face detection & embedding extraction:
1. InsightFace (`buffalo_l` / ArcFace 512-D embeddings) when installed & requested.
2. OpenCV YuNet (`FaceDetectorYN`) + SFace (`FaceRecognizerSF`, 128-D deep embeddings)
   — real deep-learning ONNX face detection, landmark alignment & recognition
   running natively on CPU in OpenCV 5 / Python 3.14.
3. OpenCV 256-D HOG/LBP/YCrCb descriptor fallback if ONNX weights are absent.

The exact active model name, version, and embedding dimension are ALWAYS stored
with each embedding in the database and surfaced in API responses and DMML Analytics.
"""
from __future__ import annotations
import logging
from pathlib import Path
from typing import List, Tuple
import cv2
import numpy as np

from app.core.config import get_settings
from app.dmml.cosine_similarity import l2_normalize
from app.dmml.face_detection import (
    DetectedFaceRegion,
    YuNetFaceDetector,
    compute_blur_score,
    MODELS_DIR,
)

logger = logging.getLogger(__name__)
settings = get_settings()

SFACE_MODEL_PATH = MODELS_DIR / "face_recognition_sface_2021dec.onnx"


def _extract_lbp_hist(gray_patch: np.ndarray, bins: int = 16) -> np.ndarray:
    h, w = gray_patch.shape
    if h < 3 or w < 3:
        return np.zeros(bins, dtype=np.float32)
    center = gray_patch[1:-1, 1:-1]
    code = np.zeros_like(center, dtype=np.uint8)
    neighbors = [
        (-1, -1, 128), (-1, 0, 64), (-1, 1, 32), (0, 1, 16),
        (1, 1, 8), (1, 0, 4), (1, -1, 2), (0, -1, 1),
    ]
    for dy, dx, weight in neighbors:
        shifted = gray_patch[1 + dy:h - 1 + dy, 1 + dx:w - 1 + dx]
        code |= np.where(shifted >= center, weight, 0).astype(np.uint8)
    hist, _ = np.histogram(code.ravel(), bins=bins, range=(0, 256))
    hist = hist.astype(np.float32)
    s = hist.sum()
    return hist / s if s > 1e-6 else hist


def extract_opencv_descriptor(face_bgr: np.ndarray) -> np.ndarray:
    """Deterministic 256-D L2-normalized HOG + LBP + YCrCb fallback descriptor."""
    resized = cv2.resize(face_bgr, (128, 128), interpolation=cv2.INTER_AREA)
    gray = cv2.cvtColor(resized, cv2.COLOR_BGR2GRAY)
    gray_eq = cv2.equalizeHist(gray).astype(np.float32)

    gx = cv2.Sobel(gray_eq, cv2.CV_32F, 1, 0, ksize=3)
    gy = cv2.Sobel(gray_eq, cv2.CV_32F, 0, 1, ksize=3)
    mag, ang = cv2.cartToPolar(gx, gy, angleInDegrees=True)
    hog_feats = []
    cell = 32
    for cy in range(4):
        for cx in range(4):
            m_cell = mag[cy * cell:(cy + 1) * cell, cx * cell:(cx + 1) * cell]
            a_cell = ang[cy * cell:(cy + 1) * cell, cx * cell:(cx + 1) * cell] % 180.0
            hist, _ = np.histogram(a_cell.ravel(), bins=8, range=(0.0, 180.0), weights=m_cell.ravel())
            hist = hist.astype(np.float32)
            s = hist.sum()
            if s > 1e-6:
                hist /= s
            hog_feats.append(hist)

    lbp_feats = []
    half = 64
    for qy in range(2):
        for qx in range(2):
            lbp_feats.append(_extract_lbp_hist(gray[qy * half:(qy + 1) * half, qx * half:(qx + 1) * half], bins=16))

    ycrcb = cv2.cvtColor(resized, cv2.COLOR_BGR2YCrCb).astype(np.float32) / 255.0
    stat_feats = []
    for cy in range(4):
        for cx in range(4):
            p = ycrcb[cy * cell:(cy + 1) * cell, cx * cell:(cx + 1) * cell]
            stat_feats.append(np.array([
                float(p[:, :, 0].mean()),
                float(p[:, :, 0].std()),
                float(p[:, :, 1].mean()),
                float(p[:, :, 2].mean()),
            ], dtype=np.float32))

    raw = np.concatenate([
        np.concatenate(hog_feats) * 1.4,
        np.concatenate(lbp_feats) * 1.0,
        np.concatenate(stat_feats) * 0.6,
    ]).astype(np.float32)
    return l2_normalize(raw)


class FaceRecognitionPipeline:
    """Singleton pipeline wrapping InsightFace or OpenCV YuNet + SFace."""

    def __init__(self):
        # Constrain OpenCV threads to 1 to minimize RAM arenas on 512 MB containers
        try:
            cv2.setNumThreads(1)
        except Exception:
            pass
        self.backend = "unavailable"
        self.model_name = "none"
        self.model_version = "0.0.0"
        self.embedding_dim = 128
        self._insight_app = None
        self._yunet: YuNetFaceDetector | None = None
        self._sface = None
        self._init_backend()

    def _init_backend(self):
        pref = (settings.FACE_MODEL_BACKEND or "auto").lower()

        # 1. Try InsightFace if auto or insightface
        if pref in ("auto", "insightface"):
            try:
                from insightface.app import FaceAnalysis  # type: ignore
                app = FaceAnalysis(name="buffalo_l", providers=["CPUExecutionProvider"])
                app.prepare(ctx_id=-1, det_size=(640, 640))
                self._insight_app = app
                self.backend = "insightface"
                self.model_name = "insightface-buffalo_l"
                self.model_version = "0.7.3"
                self.embedding_dim = 512
                logger.info("Initialized InsightFace buffalo_l backend.")
                return
            except Exception as exc:
                logger.info("InsightFace unavailable (%s). Checking OpenCV YuNet + SFace...", exc)

        # 2. OpenCV YuNet + SFace deep learning ONNX models
        detector = YuNetFaceDetector(min_face_size=settings.MIN_FACE_SIZE_PX)
        if detector.available:
            self._yunet = detector
            if SFACE_MODEL_PATH.exists() and hasattr(cv2, "FaceRecognizerSF"):
                self._sface = cv2.FaceRecognizerSF.create(str(SFACE_MODEL_PATH), "")
                self.backend = "opencv_yunet_sface"
                self.model_name = "opencv-yunet-sface"
                self.model_version = "2023mar+2021dec"
                self.embedding_dim = 128
                logger.info("Initialized OpenCV YuNet + SFace 128-D deep recognition pipeline.")
            else:
                self.backend = "opencv_yunet_hog"
                self.model_name = "opencv-yunet-hog-lbp"
                self.model_version = "2023mar+1.0"
                self.embedding_dim = 256
                logger.info("Initialized OpenCV YuNet + HOG/LBP descriptor pipeline.")
            return

        logger.warning("No ONNX face detector model found in %s.", MODELS_DIR)

    def get_model_info(self) -> dict:
        notes = {
            "insightface": "Pretrained InsightFace ArcFace 512-D deep embeddings",
            "opencv_yunet_sface": "Deep-learning OpenCV YuNet face detection (5-landmark alignment) + SFace 128-D neural facial embeddings",
            "opencv_yunet_hog": "OpenCV YuNet face detection + 256-D HOG/LBP/YCrCb descriptor",
            "unavailable": "Face detector model weights missing in backend/app/dmml/models/",
        }
        return {
            "backend": self.backend,
            "model_name": self.model_name,
            "model_version": self.model_version,
            "embedding_dim": self.embedding_dim,
            "note": notes.get(self.backend, ""),
        }

    def detect_and_extract(self, image_bgr: np.ndarray) -> Tuple[List[DetectedFaceRegion], float]:
        blur_global = compute_blur_score(image_bgr)
        if image_bgr is None or image_bgr.size == 0:
            return [], 0.0

        # InsightFace path
        if self.backend == "insightface" and self._insight_app is not None:
            faces = self._insight_app.get(image_bgr)
            h_img, w_img = image_bgr.shape[:2]
            regions: List[DetectedFaceRegion] = []
            for f in faces:
                x1, y1, x2, y2 = [int(v) for v in f.bbox]
                x1, y1 = max(0, x1), max(0, y1)
                x2, y2 = min(w_img, x2), min(h_img, y2)
                w, h = x2 - x1, y2 - y1
                if w < settings.MIN_FACE_SIZE_PX or h < settings.MIN_FACE_SIZE_PX:
                    continue
                crop = image_bgr[y1:y2, x1:x2]
                blur = compute_blur_score(crop)
                emb = l2_normalize(np.asarray(f.embedding, dtype=np.float32)).tolist()
                conf = round(float(getattr(f, "det_score", 0.9)), 3)
                quality = round(float(min(1.0, 0.5 * conf + 0.5 * min(1.0, blur / 180.0))), 3)
                regions.append(DetectedFaceRegion(
                    x=x1, y=y1, w=w, h=h, confidence=conf, blur_score=blur,
                    quality_score=quality, crop=crop, embedding=emb,
                ))
            return regions, blur_global

        # OpenCV YuNet + SFace path
        if self._yunet is not None:
            regions = self._yunet.detect(image_bgr)
            for region in regions:
                if self._sface is not None and region.raw_detection is not None:
                    aligned = self._sface.alignCrop(image_bgr, region.raw_detection)
                    feat = self._sface.feature(aligned)
                    region.embedding = l2_normalize(feat.reshape(-1)).tolist()
                else:
                    region.embedding = extract_opencv_descriptor(region.crop).tolist()
            return regions, blur_global

        return [], blur_global


_pipeline_instance: FaceRecognitionPipeline | None = None


def get_face_pipeline() -> FaceRecognitionPipeline:
    global _pipeline_instance
    if _pipeline_instance is None:
        _pipeline_instance = FaceRecognitionPipeline()
    return _pipeline_instance
