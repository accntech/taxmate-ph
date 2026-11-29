"""Check for a closed form outline in the physical PDF page coordinates."""

import sys

import fitz


def matching_caps(horizontal, left, right):
    aligned = [rule for rule in horizontal
               if abs(rule.x0 - left.x0) < 0.05 and abs(rule.x1 - right.x1) < 0.05]
    return (any(abs(rule.y0 - left.y0) < 0.05 for rule in aligned)
            and any(abs(rule.y1 - left.y1) < 0.05 for rule in aligned))


source, paper = sys.argv[1:]
side_margin, block_margin = (10 * 72 / 25.4, 12 * 72 / 25.4) if paper == 'a4' else (0.45 * 72, 0.55 * 72)
# Chromium rounds opposite page edges independently to CSS pixels.
rounding = 1.5
pdf = fitz.open(stream=sys.stdin.buffer.read(), filetype='pdf') if source == '-' else fitz.open(source)
with pdf:
    for index, page in enumerate(pdf, 1):
        fills = [path['rect'] for path in page.get_drawings() if path.get('fill') == (0, 0, 0)]
        sides = [rule for rule in fills if abs(rule.width - 0.75) < 0.05 and rule.height > 20]
        horizontal = [rule for rule in fills if abs(rule.height - 0.75) < 0.05]
        left_sides = [rule for rule in sides if side_margin - rounding <= rule.x0 < page.rect.width / 2]
        right_sides = [rule for rule in sides if page.rect.width / 2 < rule.x1 <= page.rect.width - side_margin + rounding]
        outlines = [(left, right) for left in left_sides for right in right_sides
                    if abs(left.x0 - (page.rect.width - right.x1)) < rounding
                    and abs(left.y0 - right.y0) < 0.05 and abs(left.y1 - right.y1) < 0.05
                    and matching_caps(horizontal, left, right)]
        assert outlines, f'Page {index}: expected a centered closed form outline inside the paper margins'
        left, _ = max(outlines, key=lambda pair: pair[1].x1 - pair[0].x0)
        assert left.y0 >= block_margin - rounding, f'Page {index}: form enters top margin'
        assert left.y1 <= page.rect.height - block_margin + rounding, f'Page {index}: form enters bottom margin'
