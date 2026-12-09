"""Reads the student's marks from a photo of an answer sheet.

Every required field must be readable; otherwise a BusinessRuleError tells the student what to fix,
so a wrong number or session never reaches exam-analysis.
"""

from dataclasses import dataclass

import numpy as np

from app.errors import BusinessRuleError
from app.omr import image
from app.omr.bubbles import BLANK, MULTIPLE, dark_mask, read_groups, row_offsets
from app.omr.layout import Layout


@dataclass(frozen=True)
class ReadOptions:
    # The sheet is read at this fraction of the 300 DPI reference (0.5 is about 150 DPI).
    scale: float = 0.5
    # Share of a bubble's inner disk that must be dark for it to count as marked.
    fill_threshold: float = 0.45
    # Laplacian variance below which a photo is refused as blurry.
    min_sharpness: float = 30.0
    max_pixels: int = 40_000_000


@dataclass(frozen=True)
class SheetReading:
    student_no: str  # digits as marked, without blank columns
    booklet: str
    session: str
    exam_type: str
    class_section: str  # grade and section letter, e.g. "12A", "MK"
    answers: str  # one character per question of the session: A-E, BLANK or MULTIPLE
    sharpness: float

    @property
    def marked_count(self) -> int:
        return sum(1 for answer in self.answers if answer not in (BLANK, MULTIPLE))

    @property
    def multiple_count(self) -> int:
        return self.answers.count(MULTIPLE)


def _single(values: list[str], code: str, field: str) -> str:
    value = values[0]
    if value in (BLANK, MULTIPLE):
        raise BusinessRuleError(
            code, f"{field} is not marked exactly once", field=field, blank=value == BLANK
        )
    return value


def _student_no(digits: list[str]) -> str:
    """Digits of the marked columns. Blank columns may only be at either end (left or right aligned)."""
    text = "".join(digits)
    core = text.strip(BLANK)
    if not core or BLANK in core or MULTIPLE in core:
        raise BusinessRuleError(
            "STUDENT_NO_UNREADABLE",
            "Student number has no digits, a gap or a column marked twice",
            columns_marked=len(core.replace(BLANK, "")),
        )
    return core


def read_sheet(data: bytes, layout: Layout, options: ReadOptions) -> SheetReading:
    photo = image.decode(data, options.max_pixels)
    sharpness = image.sharpness(photo)
    if sharpness < options.min_sharpness:
        raise BusinessRuleError(
            "IMAGE_TOO_BLURRY",
            "Photo is too blurry",
            sharpness=round(sharpness, 1),
            minimum=options.min_sharpness,
        )
    scale = options.scale
    sheet = image.orient(image.warp(photo, image.find_frame(photo), layout, scale), layout, scale)
    mask = dark_mask(sheet, layout.bubble_radius * scale)
    offsets = row_offsets(mask, layout.timing_marks, scale)

    def read(groups: list) -> list[str]:
        return read_groups(mask, groups, scale, layout.bubble_radius, options.fill_threshold, offsets)

    session = _single(read(layout.fields["session"]), "SESSION_UNREADABLE", "session")
    grade = _single(read(layout.fields["grade"]), "CLASS_SECTION_UNREADABLE", "grade")
    section = _single(read(layout.fields["section"]), "CLASS_SECTION_UNREADABLE", "section")
    booklet = _single(read(layout.fields["booklet"]), "BOOKLET_UNREADABLE", "booklet")
    student_no = _student_no(read(layout.fields["studentNo"]))

    session_layout = layout.sessions[session]
    answers = "".join(
        "".join(read(block[:count]))
        for block, count in zip(layout.answer_blocks, session_layout.questions, strict=True)
    )
    return SheetReading(
        student_no=student_no,
        booklet=booklet,
        session=session,
        exam_type=session_layout.exam_type,
        class_section=f"{grade}{section}",
        answers=answers,
        sharpness=sharpness,
    )


def sample_points(layout: Layout) -> np.ndarray:
    """Every bubble center of the layout, for drawing the calibration overlay."""
    groups = [group for groups in layout.fields.values() for group in groups]
    groups += [group for block in layout.answer_blocks for group in block]
    return np.concatenate([group.centers for group in groups])
