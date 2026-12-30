"""
Face Detection module for EventLens.

Supports:
1. OpenCV 5 YuNet (cv2.FaceDetectorYN) deep-learning face detector with landmarks.
2. OpenCV 4 Haar Cascade fallback when running on older OpenCV builds.
3. InsightFace (SCRFD + ArcFace) when installed via feature_extraction.py.
"""
from __future__ import annotations
from dataclasses import dataclass
from pathlib import Path
from typing import List, Optional
import cv2
import numpy as np

from app.core.config import get_settings

settings = get_settings()

MODELS_DIR = Path(__file__).parent / "models"
YUNET_MODEL_PATH = MODELS_DIR / "face_detection_yunet_2023mar.onnx"


@dataclass
class DetectedFaceRegion:
    x: int
    y: int
    w: int
    h: int
    confidence: float
    blur_score: float
    quality_score: float
    crop: np.ndarray
    raw_detection: Optional[np.ndarray] = None  # YuNet 15-float row for SFace alignCrop
    embedding: Optional[list[float]] = None


def compute_blur_score(image: np.ndarray) -> float:
    """Compute Laplacian variance as a sharpness/blur indicator (higher = sharper)."""
    if image is None or image.size == 0:
        return 0.0
    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY) if len(image.shape) == 3 else image
    return round(float(cv2.Laplacian(gray, cv2.CV_64F).var()), 2)


class YuNetFaceDetector:
    """OpenCV FaceDetectorYN (YuNet) deep-learning detector with 5 facial landmarks."""

    def __init__(self, model_path: Path = YUNET_MODEL_PATH, min_face_size: int = 40, score_threshold: float = 0.65):
        self.model_path = model_path
        self.min_face_size = min_face_size
        self.score_threshold = score_threshold
        self._detector = None
        if model_path.exists() and hasattr(cv2, "FaceDetectorYN"):
            self._detector = cv2.FaceDetectorYN.create(
                str(model_path),
                "",
                (320, 320),
                score_threshold,
                0.3,
                5000,
            )

    @property
    def available(self) -> bool:
        return self._detector is not None

    def detect(self, image_bgr: np.ndarray) -> List[DetectedFaceRegion]:
        if self._detector is None or image_bgr is None or image_bgr.size == 0:
            return []

        h_img, w_img = image_bgr.shape[:2]
        # Downscale huge images for fast detection, keep scale to map back
        max_dim = 1280
        scale = 1.0
        if max(h_img, w_img) > max_dim:
            scale = max_dim / float(max(h_img, w_img))
            resized = cv2.resize(image_bgr, (int(w_img * scale), int(h_img * scale)))
        else:
            resized = image_bgr

        rh, rw = resized.shape[:2]
        self._detector.setInputSize((rw, rh))
        _, faces = self._detector.detect(resized)
        if faces is None or len(faces) == 0:
            return []

        regions: List[DetectedFaceRegion] = []
        for det in faces:
            det_scaled = det.copy()
            if scale != 1.0:
                # Scale bbox (0..3) and 5 landmarks (4..13) back to original image coordinates
                det_scaled[:14] = det_scaled[:14] / scale

            x, y, w, h = [int(round(v)) for v in det_scaled[:4]]
            conf = float(det_scaled[14])
            x1 = max(0, x)
            y1 = max(0, y)
            x2 = min(w_img, x + w)
            y2 = min(h_img, y + h)
            bw, bh = x2 - x1, y2 - y1
            if bw < self.min_face_size or bh < self.min_face_size:
                continue

            crop = image_bgr[y1:y2, x1:x2]
            if crop.size == 0:
                continue
            blur = compute_blur_score(crop)
            size_factor = min(1.0, min(bw, bh) / 140.0)
            sharp_factor = min(1.0, blur / 180.0)
            quality = round(float(0.4 * conf + 0.3 * size_factor + 0.3 * sharp_factor), 3)

            regions.append(
                DetectedFaceRegion(
                    x=x1,
                    y=y1,
                    w=bw,
                    h=bh,
                    confidence=round(conf, 3),
                    blur_score=blur,
                    quality_score=quality,
                    crop=crop,
                    raw_detection=det_scaled,
                )
            )
        return regions


def load_image_bgr(file_path: str) -> Optional[np.ndarray]:
    """Safely decode an image file into a BGR numpy array (supports Unicode paths)."""
    data = np.fromfile(file_path, dtype=np.uint8)
    if data.size == 0:
        return None
    return cv2.imdecode(data, cv2.IMREAD_COLOR)


def decode_image_bytes(image_bytes: bytes) -> Optional[np.ndarray]:
    """Safely decode raw image bytes into a BGR numpy array."""
    if not image_bytes:
        return None
    arr = np.frombuffer(image_bytes, dtype=np.uint8)
    return cv2.imdecode(arr, cv2.IMREAD_COLOR)
