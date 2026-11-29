"""Find a continuous printed rule above the declaration on page one."""
import json
import sys

import fitz

filename, left, right, *center = sys.argv[1:]
left, right = float(left), float(right)
with fitz.open(filename) as report:
    page = report[0]
    declaration = page.search_for("penalties of perjury")
    if not declaration:
        raise ValueError("The declaration was not found on page one.")
    top = declaration[0].y0
    y_start, y_end = (float(center[0]) - 0.35, float(center[0]) + 0.35) if center else (top - 10, top)
    pixels_per_point = 6
    pixels = page.get_pixmap(
        matrix=fitz.Matrix(pixels_per_point, pixels_per_point),
        clip=fitz.Rect(left + 0.25, y_start, right - 0.25, y_end),
        colorspace=fitz.csGRAY,
    )
    samples = pixels.samples
    longest = 0
    for start in range(0, len(samples), pixels.stride):
        run = 0
        for shade in samples[start:start + pixels.width]:
            run = run + 1 if shade < 128 else 0
            longest = max(longest, run)
    print(json.dumps({"unpaintedPoints": (pixels.width - longest) / pixels_per_point}))
