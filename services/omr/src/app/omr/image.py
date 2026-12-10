"""From a phone photo to a straight image of the sheet in the layout's reference frame.

1. decode: EXIF orientation applied, oversized images refused before decoding.
2. sharpness: blurry photos are refused instead of being read wrongly.
3. find_frame: the printed magenta frame is the sheet's outline (a table edge often blends with
   white paper, the frame does not).
4. warp: a perspective transform maps the frame's corners onto the layout's frame.
5. orient: the QR code sits top left; if it is found bottom right the sheet was upside down.
"""

import io

import cv2
import numpy as np
from PIL import Image, ImageOps, UnidentifiedImageError

from app.errors import BusinessRuleError
from app.omr.layout import Layout

# Detection runs on a copy with this long edge; it only needs the frame's outline.
DETECTION_EDGE_PX = 1000
# OpenCV hue runs 0..179; the form's magenta prints at 150.
MAGENTA_HUE = (135, 170)
MIN_FRAME_AREA_RATIO = 0.2


def decode(data: bytes, max_pixels: int) -> np.ndarray:
    """BGR image with the EXIF orientation applied (phones store portrait photos sideways)."""
    try:
        with Image.open(io.BytesIO(data)) as image:
            width, height = image.size
            if width * height > max_pixels:
                raise BusinessRuleError(
                    "INVALID_IMAGE", "Image exceeds the pixel limit", width=width, height=height
                )
            rgb = ImageOps.exif_transpose(image).convert("RGB")
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as exc:
        raise BusinessRuleError(
            "INVALID_IMAGE", "Image could not be decoded", reason=type(exc).__name__
        ) from exc
    return cv2.cvtColor(np.asarray(rgb), cv2.COLOR_RGB2BGR)


def _detection_copy(bgr: np.ndarray) -> tuple[np.ndarray, float]:
    scale = DETECTION_EDGE_PX / max(bgr.shape[:2])
    if scale >= 1:
        return bgr, 1.0
    return cv2.resize(bgr, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA), scale


def sharpness(bgr: np.ndarray) -> float:
    """Variance of the Laplacian on the detection copy: low means blurry."""
    small, _ = _detection_copy(bgr)
    return float(cv2.Laplacian(cv2.cvtColor(small, cv2.COLOR_BGR2GRAY), cv2.CV_64F).var())


def _order_corners(points: np.ndarray) -> np.ndarray:
    """Top-left, top-right, bottom-right, bottom-left as seen in the photo."""
    total = points.sum(axis=1)
    diff = points[:, 1] - points[:, 0]
    return np.array(
        [
            points[np.argmin(total)],
            points[np.argmin(diff)],
            points[np.argmax(total)],
            points[np.argmax(diff)],
        ],
        dtype=np.float32,
    )


def find_frame(bgr: np.ndarray) -> np.ndarray:
    """Corners of the printed frame in photo pixels, ordered so the sheet's long side is vertical."""
    small, scale = _detection_copy(bgr)
    hsv = cv2.cvtColor(small, cv2.COLOR_BGR2HSV)
    mask = cv2.inRange(hsv, (MAGENTA_HUE[0], 70, 70), (MAGENTA_HUE[1], 255, 255))
    # Drops single magenta-ish pixels of sensor noise before taking the outline.
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    points = cv2.findNonZero(mask)
    if points is None:
        raise BusinessRuleError("SHEET_NOT_RECOGNIZED", "No magenta print found", reason="no_magenta")
    # shortcut: the hull of all magenta pixels is the frame; a magenta object next to the sheet
    # breaks it. Use the largest contour of the frame line if real photos show this.
    hull = cv2.convexHull(points)
    quad = cv2.approxPolyDP(hull, 0.02 * cv2.arcLength(hull, True), True).reshape(-1, 2)
    area = cv2.contourArea(hull)
    if len(quad) != 4 or area < MIN_FRAME_AREA_RATIO * small.shape[0] * small.shape[1]:
        raise BusinessRuleError(
            "SHEET_NOT_RECOGNIZED",
            "Frame is not a large quadrilateral",
            corners=len(quad),
            reason="frame_shape",
        )
    corners = _order_corners(quad.astype(np.float32))
    top, left = np.linalg.norm(corners[1] - corners[0]), np.linalg.norm(corners[3] - corners[0])
    if top > left:
        # Photo taken sideways: start at the bottom-left corner so the long side becomes vertical.
        # 90 and 270 degrees look alike here; orient() turns the result upright.
        corners = np.roll(corners, 1, axis=0)
    return corners / scale


def warp(bgr: np.ndarray, corners: np.ndarray, layout: Layout, scale: float) -> np.ndarray:
    """Straight sheet in the reference frame, `scale` times the reference size."""
    matrix = cv2.getPerspectiveTransform(corners.astype(np.float32), layout.frame * scale)
    width, height = (round(side * scale) for side in layout.size)
    return cv2.warpPerspective(
        bgr, matrix, (width, height), flags=cv2.INTER_AREA, borderValue=(255, 255, 255)
    )


def _qr_darkness(gray: np.ndarray, box: tuple[int, int, int, int]) -> float:
    x0, y0, x1, y1 = box
    return float(255 - gray[y0:y1, x0:x1].mean())


def orient(sheet: np.ndarray, layout: Layout, scale: float) -> np.ndarray:
    """Turns the sheet upright using the QR code, which is printed only in the top-left corner."""
    gray = cv2.cvtColor(sheet, cv2.COLOR_BGR2GRAY)
    height, width = gray.shape
    x0, y0, x1, y1 = (round(value * scale) for value in layout.qr)
    upright = _qr_darkness(gray, (x0, y0, x1, y1))
    flipped = _qr_darkness(gray, (width - x1, height - y1, width - x0, height - y0))
    return cv2.rotate(sheet, cv2.ROTATE_180) if flipped > upright else sheet
