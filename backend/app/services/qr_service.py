import io
from pathlib import Path
import qrcode
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas
from app.core.config import get_settings

settings = get_settings()


def build_event_url(token: str) -> str:
    base = settings.FRONTEND_BASE_URL.rstrip("/")
    return f"{base}/e/{token}"


def generate_qr_png_bytes(url: str, box_size: int = 12, border: int = 3) -> bytes:
    qr = qrcode.QRCode(
        version=None,
        error_correction=qrcode.constants.ERROR_CORRECT_H,
        box_size=box_size,
        border=border,
    )
    qr.add_data(url)
    qr.make(fit=True)
    img = qr.make_image(fill_color="#0f172a", back_color="#ffffff")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def save_qr_png(event_id: str, url: str) -> Path:
    data = generate_qr_png_bytes(url)
    out = settings.storage_path / "qr" / f"{event_id}.png"
    out.write_bytes(data)
    return out


def generate_qr_pdf_bytes(event_name: str, event_code: str, location: str | None, url: str) -> bytes:
    png_bytes = generate_qr_png_bytes(url, box_size=14, border=2)
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    width, height = A4

    # Header band
    c.setFillColorRGB(0.06, 0.09, 0.16)
    c.rect(0, height - 110, width, 110, fill=1, stroke=0)

    c.setFillColorRGB(1, 1, 1)
    c.setFont("Helvetica-Bold", 26)
    c.drawCentredString(width / 2, height - 58, "EVENTLENS")
    c.setFont("Helvetica", 12)
    c.setFillColorRGB(0.75, 0.82, 0.95)
    c.drawCentredString(width / 2, height - 82, "Your Memories, Found in Seconds.")

    # Event title
    c.setFillColorRGB(0.06, 0.09, 0.16)
    c.setFont("Helvetica-Bold", 22)
    c.drawCentredString(width / 2, height - 170, event_name[:60])

    c.setFont("Helvetica", 12)
    c.setFillColorRGB(0.35, 0.4, 0.5)
    subtitle = f"Event Code: {event_code}"
    if location:
        subtitle += f"  |  {location[:50]}"
    c.drawCentredString(width / 2, height - 196, subtitle)

    # QR Image
    qr_size = 280
    qr_img = ImageReader(io.BytesIO(png_bytes))
    c.setStrokeColorRGB(0.85, 0.88, 0.92)
    c.roundRect((width - qr_size - 32) / 2, height - 515, qr_size + 32, qr_size + 32, 16, stroke=1, fill=0)
    c.drawImage(qr_img, (width - qr_size) / 2, height - 499, width=qr_size, height=qr_size)

    # Instructions
    c.setFillColorRGB(0.1, 0.14, 0.24)
    c.setFont("Helvetica-Bold", 15)
    c.drawCentredString(width / 2, height - 560, "Scan this QR code to find your event photos")
    c.setFont("Helvetica", 11)
    c.setFillColorRGB(0.35, 0.4, 0.5)
    c.drawCentredString(width / 2, height - 585, "1. Scan with your phone camera   2. Upload a clear selfie   3. Download your memories")

    c.setFont("Helvetica", 9)
    c.setFillColorRGB(0.45, 0.5, 0.6)
    c.drawCentredString(width / 2, 48, url)
    c.drawCentredString(width / 2, 30, "Powered by EventLens AI Face Recognition & DMML")

    c.showPage()
    c.save()
    return buf.getvalue()
