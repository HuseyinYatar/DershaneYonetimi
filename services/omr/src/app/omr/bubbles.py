"""How full each bubble is.

The form is printed in magenta. In the red channel magenta is almost as bright as paper, while
pencil stays dark, so the printed rings and letters vanish and only the student's marks remain.
"""

import cv2
import numpy as np

from app.omr.layout import Group, TimingMarks

# Only the inner part of a bubble is sampled, so the printed ring never counts.
INNER_RADIUS_RATIO = 0.55


def dark_mask(sheet: np.ndarray, bubble_radius: float) -> np.ndarray:
    """1 where the red channel is darker than its surroundings (pencil, black print), else 0.

    A local threshold copes with a shadow across part of the photo.
    """
    red = sheet[:, :, 2]
    block = int(bubble_radius * 5) | 1  # odd, a few bubbles wide
    binary = cv2.adaptiveThreshold(red, 1, cv2.ADAPTIVE_THRESH_MEAN_C, cv2.THRESH_BINARY_INV, block, 25)
    return binary


def row_offsets(mask: np.ndarray, marks: TimingMarks, scale: float) -> tuple[np.ndarray, np.ndarray]:
    """Measured minus expected y of each timing mark found, as (expected_y, offset).

    A page that is not perfectly flat shifts rows by a few pixels after the warp; the marks show
    by how much at each height. Empty arrays when no mark is found (then nothing is corrected).
    """
    x0, x1 = (round(value * scale) for value in marks.x)
    margin = round((x1 - x0) / 2)
    strip = mask[:, max(x0 - margin, 0) : x1 + margin].astype(np.uint8)
    count, _, stats, centroids = cv2.connectedComponentsWithStats(strip)
    expected = marks.ys * scale
    mark_width = (x1 - x0) * 0.6
    found = np.array(
        [centroids[i, 1] for i in range(1, count) if stats[i, cv2.CC_STAT_WIDTH] >= mark_width], dtype=float
    )
    if found.size == 0:
        return np.empty(0), np.empty(0)
    nearest = found[np.abs(found[None, :] - expected[:, None]).argmin(axis=1)]
    offsets = nearest - expected
    close = np.abs(offsets) < marks.pitch * scale / 3
    return expected[close], offsets[close]


def fill_ratios(mask: np.ndarray, centers: np.ndarray, radius: float) -> np.ndarray:
    """Share of dark pixels in the inner disk of each bubble, for centers of any shape (..., 2)."""
    inner = max(radius * INNER_RADIUS_RATIO, 1.0)
    span = np.arange(-int(inner), int(inner) + 1)
    dy, dx = np.meshgrid(span, span, indexing="ij")
    disk = (dx**2 + dy**2) <= inner**2
    dx, dy = dx[disk], dy[disk]
    flat = centers.reshape(-1, 2)
    xs = np.clip(np.rint(flat[:, 0, None]) + dx, 0, mask.shape[1] - 1).astype(int)
    ys = np.clip(np.rint(flat[:, 1, None]) + dy, 0, mask.shape[0] - 1).astype(int)
    return mask[ys, xs].mean(axis=1).reshape(centers.shape[:-1])


BLANK = " "
MULTIPLE = "*"


def choose(groups: list[Group], ratios: np.ndarray, threshold: float) -> list[str]:
    """Value of each group: the marked bubble, BLANK when none, MULTIPLE when several."""
    marked = ratios >= threshold
    result = []
    for group, row in zip(groups, marked, strict=True):
        hits = np.flatnonzero(row)
        result.append(BLANK if hits.size == 0 else group.values[hits[0]] if hits.size == 1 else MULTIPLE)
    return result


def read_groups(
    mask: np.ndarray,
    groups: list[Group],
    scale: float,
    radius: float,
    threshold: float,
    offsets: tuple[np.ndarray, np.ndarray],
) -> list[str]:
    """Reads groups that have the same number of bubbles (digit columns, question rows)."""
    centers = np.stack([group.centers for group in groups]) * scale
    expected_y, offset = offsets
    if expected_y.size:
        centers[..., 1] += np.interp(centers[..., 1], expected_y, offset)
    return choose(groups, fill_ratios(mask, centers, radius * scale), threshold)
