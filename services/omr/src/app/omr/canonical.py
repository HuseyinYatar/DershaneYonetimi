"""The result line exam-analysis reads (optical format `omr-canonical-v2`, seed/catalog.json there).

Fixed width, UTF-8, one line:
  studentNo     0..12   left aligned, padded with spaces
  booklet      12..13
  classSection 13..17   e.g. "12A ", "MK  "
  sheetRef     17..53   file id of the photo (OMR_SHEET)
  answers      53..213  160 characters: A-E, " " blank, "*" several marks; unused questions blank
"""

import uuid

FORMAT_CODE = "omr-canonical-v2"
STUDENT_NO_LENGTH = 12
CLASS_SECTION_LENGTH = 4
ANSWERS_LENGTH = 160


def format_line(
    *, student_no: str, booklet: str, class_section: str, sheet_ref: uuid.UUID, answers: str
) -> str:
    if len(student_no) > STUDENT_NO_LENGTH or len(class_section) > CLASS_SECTION_LENGTH:
        raise ValueError("Student number or class section does not fit the line")
    if len(booklet) != 1 or len(answers) > ANSWERS_LENGTH:
        raise ValueError("Booklet must be one character and answers at most 160")
    return (
        student_no.ljust(STUDENT_NO_LENGTH)
        + booklet
        + class_section.ljust(CLASS_SECTION_LENGTH)
        + str(sheet_ref)
        + answers.ljust(ANSWERS_LENGTH)
        + "\n"
    )
