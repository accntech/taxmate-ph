"""Check for a closed form outline in the physical PDF page coordinates."""

import sys

import fitz


def matching_caps(horizontal, left, right):
    aligned = [rule for rule in horizontal
               if abs(rule.x0 - left.x0) < 0.05 and abs(rule.x1 - right.x1) < 0.05]
    return (any(abs(rule.y0 - left.y0) < 0.05 for rule in aligned)
            and any(abs(rule.y1 - left.y1) < 0.05 for rule in aligned))


source = sys.argv[1]
pdf = fitz.open(stream=sys.stdin.buffer.read(), filetype='pdf') if source == '-' else fitz.open(source)
with pdf:
    for index, page in enumerate(pdf, 1):
        fills = [path['rect'] for path in page.get_drawings() if path.get('fill') == (0, 0, 0)]
        sides = [rule for rule in fills if abs(rule.width - 0.75) < 0.05 and rule.height > 20]
        horizontal = [rule for rule in fills if abs(rule.height - 0.75) < 0.05]
        desired_inset = 1.4 * 72
        left = max((rule for rule in sides if abs(rule.x0 - desired_inset) < 0.6),
                   key=lambda rule: rule.height, default=None)
        right = max((rule for rule in sides if abs(page.rect.width - rule.x1 - desired_inset) < 0.6),
                    key=lambda rule: rule.height, default=None)
        assert left and right, f'Page {index}: expected black side rules at {desired_inset} pt'
        assert abs(left.x0 - (page.rect.width - right.x1)) < 0.6, f'Page {index}: unequal visible side insets'
        assert abs(left.y0 - right.y0) < 0.05 and abs(left.y1 - right.y1) < 0.05, f'Page {index}: unequal side rule lengths'
        assert matching_caps(horizontal, left, right), f'Page {index}: open top or bottom border'
