"""Synthetic photos of the ProNET YKS-1 sheet, drawn from the layout itself.

The real form's design belongs to ProNet and is not stored in this public repository, so tests
draw what the reader relies on: the magenta frame and bubble rings, the black QR block and timing
marks, and pencil marks. Then the "photo" is taken: perspective, rotation, a grey table, noise.
"""

import io
from dataclasses import dataclass, field

import cv2
import numpy as np
from PIL import Image

from app.omr.layout import Group, Layout

MAGENTA = (255, 0, 255)  # BGR
PENCIL = (70, 70, 70)
RENDER_SCALE = 0.6  # about 180 DPI, like a phone photo of an A4 sheet


@dataclass
class Marks:
    student_no: str = "1234567"
    booklet: str = "A"
    session: str = "1"
    grade: str = "12"
    section: str = "A"
    # question index (0-based over all columns of the session) -> letters to mark
    answers: dict[int, str] = field(default_factory=dict)


def _center(group: Group, value: str) -> np.ndarray:
    return group.centers[group.values.index(value)]


def _session_questions(layout: Layout, session: str) -> list[Group]:
    counts = layout.sessions[session].questions
    return [
        group for block, count in zip(layout.answer_blocks, counts, strict=True) for group in block[:count]
    ]


def render(layout: Layout, marks: Marks) -> np.ndarray:
    """A straight, clean sheet in the layout's reference frame at RENDER_SCALE."""
    s = RENDER_SCALE
    width, height = (round(side * s) for side in layout.size)
    sheet = np.full((height, width, 3), 255, np.uint8)
    corners = np.rint(layout.frame * s).astype(np.int32)
    cv2.polylines(sheet, [corners], isClosed=True, color=MAGENTA, thickness=max(round(12 * s), 2))
    radius = round(layout.bubble_radius * s)

    every = [g for groups in layout.fields.values() for g in groups]
    every += [g for block in layout.answer_blocks for g in block]
    for group in every:
        for x, y in group.centers * s:
            cv2.circle(sheet, (round(x), round(y)), radius, MAGENTA, max(round(2 * s), 1))

    x0, y0, x1, _ = (round(v * s) for v in layout.qr)
    rng = np.random.default_rng(7)
    cells = rng.random((21, 21)) > 0.5
    cell = (x1 - x0) / 21
    for (row, col), black in np.ndenumerate(cells):
        if black:
            top_left = (round(x0 + col * cell), round(y0 + row * cell))
            bottom_right = (round(x0 + (col + 1) * cell), round(y0 + (row + 1) * cell))
            cv2.rectangle(sheet, top_left, bottom_right, (0, 0, 0), -1)
    marks_x = [round(v * s) for v in layout.timing_marks.x]
    for y in layout.timing_marks.ys * s:
        cv2.rectangle(sheet, (marks_x[0], round(y - 8 * s)), (marks_x[1], round(y + 8 * s)), (0, 0, 0), -1)

    _pencil(sheet, layout, marks, radius)
    return sheet


def _pencil(sheet: np.ndarray, layout: Layout, marks: Marks, radius: int) -> None:
    s = RENDER_SCALE

    def fill(point: np.ndarray) -> None:
        cv2.circle(sheet, (round(point[0] * s), round(point[1] * s)), round(radius * 0.85), PENCIL, -1)

    columns = layout.fields["studentNo"]
    for column, digit in zip(columns, marks.student_no.rjust(len(columns)), strict=True):
        if digit != " ":
            fill(_center(column, digit))
    if marks.booklet:
        fill(_center(layout.fields["booklet"][0], marks.booklet))
    for session in marks.session:
        fill(_center(layout.fields["session"][0], session))
    if marks.grade:
        fill(_center(layout.fields["grade"][0], marks.grade))
    if marks.section:
        fill(_center(layout.fields["section"][0], marks.section))
    questions = _session_questions(layout, marks.session[:1] or "1")
    for index, letters in marks.answers.items():
        for letter in letters:
            fill(_center(questions[index], letter))


def photograph(
    sheet: np.ndarray, *, rotate: int = 0, tilt: float = 0.06, noise: float = 6.0, blur: int = 0
) -> bytes:
    """JPEG of the sheet lying on a grey table, seen at an angle, rotated by 0/90/180/270 degrees."""
    height, width = sheet.shape[:2]
    pad = round(0.15 * max(height, width))
    canvas_w, canvas_h = width + 2 * pad, height + 2 * pad
    source = np.float32([[0, 0], [width, 0], [width, height], [0, height]])
    shift = tilt * width
    target = np.float32(
        [
            [pad + shift, pad],
            [pad + width - shift * 0.4, pad + shift * 0.5],
            [pad + width, pad + height],
            [pad - shift * 0.3, pad + height - shift * 0.2],
        ]
    )
    matrix = cv2.getPerspectiveTransform(source, target)
    photo = cv2.warpPerspective(sheet, matrix, (canvas_w, canvas_h), borderValue=(120, 125, 130))
    if blur:
        photo = cv2.GaussianBlur(photo, (blur | 1, blur | 1), 0)
    if noise:
        grain = np.random.default_rng(1).normal(0, noise, photo.shape)
        photo = np.clip(photo.astype(float) + grain, 0, 255).astype(np.uint8)
    rotations = {90: cv2.ROTATE_90_CLOCKWISE, 180: cv2.ROTATE_180, 270: cv2.ROTATE_90_COUNTERCLOCKWISE}
    if rotate:
        photo = cv2.rotate(photo, rotations[rotate])
    buffer = io.BytesIO()
    Image.fromarray(cv2.cvtColor(photo, cv2.COLOR_BGR2RGB)).save(buffer, format="JPEG", quality=85)
    return buffer.getvalue()
