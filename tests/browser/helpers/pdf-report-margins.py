"""Verify that the report header and footer reach the selected PDF margins."""

import re
import sys

import fitz


paper, *paths = sys.argv[1:]
horizontal, vertical = (10 * 72 / 25.4, 12 * 72 / 25.4) if paper == 'a4' else (0.45 * 72, 0.55 * 72)

pdf = fitz.open(paths[0]) if paths else fitz.open(stream=sys.stdin.buffer.read(), filetype='pdf')
with pdf:
    for index, page in enumerate(pdf, 1):
        titles = page.search_for('BIR Form No.')
        page_numbers = page.search_for(f'Page {index} of {len(pdf)}')
        assert titles and page_numbers, f'Page {index}: missing report title or page number'
        title = min(titles, key=lambda box: box.y0)
        number = min(page_numbers, key=lambda box: box.y0)
        footer = [word for word in page.get_text('words')
                  if abs(page.rect.height - word[3] - vertical) < 2]
        assert len(footer) == 1 and re.fullmatch(r'\d{2}/\d{2}/\d{4}', footer[0][4]), (
            f'Page {index}: expected only a date in the report footer, found {footer}'
        )
        date = footer[0]

        # Text bounds include the font metrics and Chromium rounds print edges to pixels.
        for edge, actual, expected in (
            ('header left', title.x0, horizontal),
            ('header right', page.rect.width - number.x1, horizontal),
            ('header top', title.y0, vertical),
            ('footer right', page.rect.width - date[2], horizontal),
            ('footer bottom', page.rect.height - date[3], vertical),
        ):
            assert abs(actual - expected) < 2, (
                f'Page {index}: {edge} margin is {actual:.2f} pt, expected {expected:.2f} pt'
            )
