"""Verify that the report header and footer reach the selected PDF margins."""

import re
import sys

import fitz


paper, source_text, *paths = sys.argv[1:]
horizontal, vertical = (10 * 72 / 25.4, 12 * 72 / 25.4) if paper == 'a4' else (0.45 * 72, 0.55 * 72)

pdf = fitz.open(paths[0]) if paths else fitz.open(stream=sys.stdin.buffer.read(), filetype='pdf')
with pdf:
    for index, page in enumerate(pdf, 1):
        titles = page.search_for('BIR Form No.')
        page_numbers = page.search_for(f'Page {index} of {len(pdf)}')
        sources = page.search_for(source_text)
        assert titles and page_numbers and sources, f'Page {index}: missing report title, page number or source'
        title = min(titles, key=lambda box: box.y0)
        number = min(page_numbers, key=lambda box: box.y0)
        source = max(sources, key=lambda box: box.y0)
        dates = [word for word in page.get_text('words')
                 if abs(word[1] - source.y0) < 1 and re.fullmatch(r'\d{2}/\d{2}/\d{4}', word[4])]
        assert dates, f'Page {index}: missing report date'
        date = max(dates, key=lambda word: word[2])

        # Text bounds include the font metrics and Chromium rounds print edges to pixels.
        for edge, actual, expected in (
            ('header left', title.x0, horizontal),
            ('header right', page.rect.width - number.x1, horizontal),
            ('header top', title.y0, vertical),
            ('footer left', source.x0, horizontal),
            ('footer right', page.rect.width - date[2], horizontal),
            ('footer bottom', page.rect.height - source.y1, vertical),
        ):
            assert abs(actual - expected) < 2, (
                f'Page {index}: {edge} margin is {actual:.2f} pt, expected {expected:.2f} pt'
            )
