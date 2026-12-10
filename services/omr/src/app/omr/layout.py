"""Where every bubble of an answer sheet form is, read from layouts/<form>.json.

Coordinates are pixels of a straight 300 DPI scan of the form (the reference frame). A photo is
warped onto that frame (image.py), so the same coordinates hold for every photo.
"""

import json
from dataclasses import dataclass
from functools import cache
from pathlib import Path
from typing import Any

import numpy as np

LAYOUT_DIR = Path(__file__).parent / "layouts"


@dataclass(frozen=True)
class Group:
    """Bubbles of which at most one may be marked: one digit, one question, one booklet type."""

    centers: np.ndarray  # (n, 2) x, y
    values: tuple[str, ...]


@dataclass(frozen=True)
class SessionLayout:
    """Which exam a session ("oturum") bubble stands for and how many questions each column holds."""

    exam_type: str
    questions: tuple[int, ...]


@dataclass(frozen=True)
class TimingMarks:
    """Black marks on the right edge, one per bubble row; they correct a slightly bent page."""

    x: tuple[float, float]
    first_y: float
    pitch: float
    count: int

    @property
    def ys(self) -> np.ndarray:
        return self.first_y + self.pitch * np.arange(self.count)


@dataclass(frozen=True)
class Layout:
    form: str
    size: tuple[int, int]  # width, height
    frame: np.ndarray  # (4, 2) corners of the printed frame: top-left, top-right, bottom-right, bottom-left
    qr: tuple[int, int, int, int]  # x0, y0, x1, y1
    bubble_radius: float
    timing_marks: TimingMarks
    fields: dict[str, list[Group]]
    answer_blocks: list[list[Group]]  # one list of rows (questions) per answer column
    sessions: dict[str, SessionLayout]

    @property
    def max_questions(self) -> int:
        return sum(len(block) for block in self.answer_blocks)


def _groups(spec: dict[str, Any]) -> list[Group]:
    cols, rows = spec["cols"], spec["rows"]
    origin = np.array(spec["origin"], dtype=float)
    step_x, step_y = spec["step"]
    col_index, row_index = np.meshgrid(np.arange(cols), np.arange(rows), indexing="ij")
    # centers[c, r] is the bubble in column c, row r.
    centers = origin + np.stack([col_index * step_x, row_index * step_y], axis=-1)
    values = tuple(spec["values"])
    match spec["group"]:
        case "column":  # a digit column: its rows are the values
            return [Group(centers[c], values) for c in range(cols)]
        case "row":  # a question: its columns are the options
            return [Group(centers[:, r], values) for r in range(rows)]
        case "single":  # every bubble is one choice, column after column
            return [Group(centers.reshape(-1, 2), values)]
    raise ValueError(f"Unknown group kind {spec['group']!r}")


@cache
def load_layout(form: str) -> Layout:
    raw = json.loads((LAYOUT_DIR / f"{form}.json").read_text(encoding="utf-8"))
    marks = raw["timingMarks"]
    layout = Layout(
        form=raw["form"],
        size=tuple(raw["size"]),
        frame=np.array(raw["frame"], dtype=np.float32),
        qr=tuple(raw["qr"]),
        bubble_radius=float(raw["bubbleRadius"]),
        timing_marks=TimingMarks(tuple(marks["x"]), marks["firstY"], marks["pitch"], marks["count"]),
        fields={name: _groups(spec) for name, spec in raw["fields"].items()},
        answer_blocks=[_groups(spec) for spec in raw["answerBlocks"]],
        sessions={
            key: SessionLayout(value["examType"], tuple(value["questions"]))
            for key, value in raw["sessions"].items()
        },
    )
    for key, session in layout.sessions.items():
        if len(session.questions) != len(layout.answer_blocks) or any(
            count > len(block) for count, block in zip(session.questions, layout.answer_blocks, strict=True)
        ):
            raise ValueError(f"Session {key} of {form} asks for more questions than the sheet has")
    return layout
