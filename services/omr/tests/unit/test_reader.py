import io
import uuid

import pytest
from PIL import Image

from app.errors import BusinessRuleError
from app.omr.canonical import format_line
from app.omr.layout import load_layout
from app.omr.reader import ReadOptions, read_sheet
from tests.sheet_factory import Marks, photograph, render

LAYOUT = load_layout("pronet-yks-1")
OPTIONS = ReadOptions()

# A few answers in every TYT column (Türkçe 0-39, Sosyal 40-59, Temel Mat 60-99, Fen 100-119).
TYT_ANSWERS = {0: "A", 1: "B", 2: "C", 39: "E", 40: "D", 59: "A", 60: "B", 99: "C", 100: "E", 119: "D"}


def expected_answers(answers: dict[int, str], count: int) -> str:
    return "".join(answers.get(i, " ") if len(answers.get(i, " ")) == 1 else "*" for i in range(count))


@pytest.mark.parametrize("rotate", [0, 90, 180, 270])
def test_reads_every_field_of_a_photo_at_any_rotation(rotate: int) -> None:
    marks = Marks(
        student_no="1234567", booklet="B", session="1", grade="12", section="K", answers=TYT_ANSWERS
    )

    reading = read_sheet(photograph(render(LAYOUT, marks), rotate=rotate), LAYOUT, OPTIONS)

    assert reading.student_no == "1234567"
    assert reading.booklet == "B"
    assert reading.session == "1"
    assert reading.exam_type == "TYT"
    assert reading.class_section == "12K"
    assert reading.answers == expected_answers(TYT_ANSWERS, 120)
    assert reading.marked_count == len(TYT_ANSWERS)


def test_session_two_reads_four_columns_of_forty_as_ayt() -> None:
    answers = {0: "A", 79: "B", 80: "C", 159: "E"}
    marks = Marks(session="2", grade="M", section="Ö", answers=answers)

    reading = read_sheet(photograph(render(LAYOUT, marks)), LAYOUT, OPTIONS)

    assert reading.exam_type == "AYT"
    assert reading.class_section == "MÖ"
    assert reading.answers == expected_answers(answers, 160)


def test_two_marks_on_one_question_read_as_multiple() -> None:
    reading = read_sheet(photograph(render(LAYOUT, Marks(answers={5: "AC"}))), LAYOUT, OPTIONS)

    assert reading.answers[5] == "*"
    assert reading.multiple_count == 1


def test_short_number_written_right_aligned_keeps_its_digits() -> None:
    reading = read_sheet(photograph(render(LAYOUT, Marks(student_no="482"))), LAYOUT, OPTIONS)

    assert reading.student_no == "482"


@pytest.mark.parametrize(
    ("marks", "code"),
    [
        (Marks(student_no=""), "STUDENT_NO_UNREADABLE"),
        (Marks(student_no="12 4567"), "STUDENT_NO_UNREADABLE"),
        (Marks(booklet=""), "BOOKLET_UNREADABLE"),
        (Marks(session="12"), "SESSION_UNREADABLE"),
        (Marks(grade=""), "CLASS_SECTION_UNREADABLE"),
        (Marks(section=""), "CLASS_SECTION_UNREADABLE"),
    ],
)
def test_missing_or_ambiguous_required_field_is_refused(marks: Marks, code: str) -> None:
    with pytest.raises(BusinessRuleError) as error:
        read_sheet(photograph(render(LAYOUT, marks)), LAYOUT, OPTIONS)

    assert error.value.code == code


def test_blurry_photo_is_refused() -> None:
    with pytest.raises(BusinessRuleError) as error:
        read_sheet(photograph(render(LAYOUT, Marks()), blur=31, noise=0), LAYOUT, OPTIONS)

    assert error.value.code == "IMAGE_TOO_BLURRY"


def test_photo_without_the_sheet_is_refused() -> None:
    buffer = io.BytesIO()
    Image.new("RGB", (1200, 1600), (200, 200, 200)).save(buffer, format="JPEG")

    with pytest.raises(BusinessRuleError) as error:
        read_sheet(buffer.getvalue(), LAYOUT, ReadOptions(min_sharpness=0))

    assert error.value.code == "SHEET_NOT_RECOGNIZED"


def test_not_an_image_is_refused() -> None:
    with pytest.raises(BusinessRuleError) as error:
        read_sheet(b"%PDF-1.7 not a photo", LAYOUT, OPTIONS)

    assert error.value.code == "INVALID_IMAGE"


def test_canonical_line_has_fixed_columns() -> None:
    sheet_ref = uuid.UUID("11111111-2222-3333-4444-555555555555")

    line = format_line(
        student_no="1234567", booklet="A", class_section="12A", sheet_ref=sheet_ref, answers="AB *C"
    )

    assert len(line) == 12 + 1 + 4 + 36 + 160 + 1
    assert line[0:12] == "1234567     "
    assert line[12] == "A"
    assert line[13:17] == "12A "
    assert line[17:53] == str(sheet_ref)
    assert line[53:58] == "AB *C"
    assert line.endswith(" \n")
