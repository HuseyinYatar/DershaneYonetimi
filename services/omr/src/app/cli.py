"""Command line tools.

python -m app.cli calibrate <photo> <out.png> [--form pronet-yks-1]
    Straightens the photo like the service does and draws every bubble of the layout on it
    (green: empty, red: marked). If the circles sit on the printed bubbles, the layout fits.
python -m app.cli read <photo> [--form pronet-yks-1]
    Prints what the service would read from the photo.
"""

import argparse
from pathlib import Path

import cv2
import numpy as np

from app.omr import image
from app.omr.bubbles import dark_mask, fill_ratios, row_offsets
from app.omr.layout import load_layout
from app.omr.reader import ReadOptions, read_sheet, sample_points


def calibrate(photo: Path, out: Path, form: str) -> None:
    layout = load_layout(form)
    options = ReadOptions()
    scale = 1.0
    sheet = image.decode(photo.read_bytes(), options.max_pixels)
    sheet = image.orient(image.warp(sheet, image.find_frame(sheet), layout, scale), layout, scale)
    mask = dark_mask(sheet, layout.bubble_radius)
    expected_y, offset = row_offsets(mask, layout.timing_marks, scale)
    centers = sample_points(layout).copy()
    if expected_y.size:
        centers[:, 1] += np.interp(centers[:, 1], expected_y, offset)
    ratios = fill_ratios(mask, centers, layout.bubble_radius)
    for (x, y), ratio in zip(centers, ratios, strict=True):
        color = (0, 0, 255) if ratio >= options.fill_threshold else (0, 160, 0)
        cv2.circle(sheet, (round(x), round(y)), round(layout.bubble_radius), color, 2)
    for y in layout.timing_marks.ys:
        cv2.line(
            sheet,
            (round(layout.timing_marks.x[0]), round(y)),
            (round(layout.timing_marks.x[1]), round(y)),
            (255, 0, 0),
            2,
        )
    cv2.imwrite(str(out), sheet)
    print(f"{len(centers)} bubbles, {len(expected_y)} timing marks found, written to {out}")


def read(photo: Path, form: str) -> None:
    reading = read_sheet(photo.read_bytes(), load_layout(form), ReadOptions())
    print(reading)


def main() -> None:
    parser = argparse.ArgumentParser(prog="app.cli")
    commands = parser.add_subparsers(dest="command", required=True)
    calibrate_parser = commands.add_parser("calibrate")
    calibrate_parser.add_argument("photo", type=Path)
    calibrate_parser.add_argument("out", type=Path)
    calibrate_parser.add_argument("--form", default="pronet-yks-1")
    read_parser = commands.add_parser("read")
    read_parser.add_argument("photo", type=Path)
    read_parser.add_argument("--form", default="pronet-yks-1")
    args = parser.parse_args()
    if args.command == "calibrate":
        calibrate(args.photo, args.out, args.form)
    else:
        read(args.photo, args.form)


if __name__ == "__main__":
    main()
