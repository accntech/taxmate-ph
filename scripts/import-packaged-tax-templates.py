"""Import inert return HTML and print artwork from a verified 7.9.6.2 extraction.

Usage: python3 scripts/import-packaged-tax-templates.py EXTRACTED_DIRECTORY BIRForms.exe
Requires beautifulsoup4 and lxml. The HTA scripts and styles are never executed.
"""
from copy import copy
from hashlib import sha256
from pathlib import Path
import json
import re
import sys

from bs4 import BeautifulSoup, Comment

FORM_REVISIONS = {
    'corporate-income': '1704',
    'capital-gains': '1706 1707 1707v2018 1707v2021 1707A 1707Av2021',
    'transfer-tax': '1800 1800v2018 1801 1801v2018',
    'documentary-stamp': '2000 2000v2018 2000OT 2000OTv2018',
    'excise': ('2200A 2200Av2020 2200AN 2200ANv2018 2200Cv2018 2200M 2200Mv2018 '
               '2200P 2200Pv2020 2200S 2200T 2200Tv2020'),
}
FORM_ARTWORK_DIRS = {
    code: f'/forms/{category}/{code.lower()}/'
    for category, revisions in FORM_REVISIONS.items()
    for code in revisions.split()
}
IMAGE_EXCISE = {'2200A', '2200S', '2200T'}
SHARED_ARTWORK = {
    'img/bcs_new.png': '/forms/shared/ebirforms-7.9.6.2-bcs-new.png',
    'img/birflog.gif': '/forms/shared/ebirforms-7.9.6.2-birflog.gif',
    'img/header_logo.png': '/forms/shared/ebirforms-7.9.6.2-header-logo.png',
}
IGNORED_IDS = '''PageFooter hiddenProfile hiddenEnroll SubmitPage GuidelinesPage ebirConfirmOnline
ebirEnroll modalImport modalExport printMenu modalRowCounter'''.split()
APP_IMAGES = {'ebirforms_icon.png', 'efps_icon.png'}
SAFE_TAGS = set('a b big br caption center col colgroup dd div dl dt em fieldset font h1 h2 h3 h4 hr i img input label legend li ol option p pre s select small span strong sub sup table tbody td textarea tfoot th thead tr u ul'.split())
SAFE_ATTRS = set('align alt bgcolor border cellpadding cellspacing checked class color colspan face for height id maxlength name rowspan selected size src style type valign value width'.split())
UNSAFE_CSS = re.compile(r'url\s*\(|expression\s*\(|behavior\s*:|@import|[\\<>]', re.I)
PAYMENT = re.compile(r'^(?:part\s+[IVXLC]+\s*[.·—–:-]?\s*)?details\s+of\s+payment$', re.I)
PAYMENT_END = re.compile(
    r'^(?:Machine Validation|Stamp of Receiving|\*?Note:|(?:I(?:/We)?|We)\s+declare|'
    r'Part\s+[IVXLC]+\s*[.·—–:-]|Schedule\s+\d)',
    re.I,
)
CERTIFICATION = re.compile(r'\bdeclare,?\s+under the penalties of perjury|^Machine Validation', re.I)
LEGACY_SIGNATURE = (
    ('Taxpayer/Authorized Agent Signature over Printed Name', 'signatory'),
    ('Title/Position of Signatory', 'designation'),
)
SIGNATURE_FIELDS = {
    '1704': (
        ('President/Vice-President/Authorized Representative', 'president'),
        ('Treasurer/Asst. Treasurer/Authorized Representative', 'treasurer'),
    ),
    '1706': LEGACY_SIGNATURE,
    '1707': LEGACY_SIGNATURE,
}
FIXED_ATC_INPUTS = {
    '1706': ('frm1706:txt4', 'frm1706:txt4C'),
    '1707': ('frm1707:txt4', 'frm1707:txt4C'),
    '1707v2018': ('frm1707:txtPg1I3Indiv', 'frm1707:txtPg1I3Corp'),
    '1707v2021': ('frm1707:txtPg1I3Indiv', 'frm1707:txtPg1I3Corp'),
    '1707Av2021': ('frm1707Av2021:txtI4TCII030', 'frm1707Av2021:txtI4ATCIC110'),
}
FIXED_MINERAL_RATE = re.compile(r'^frm2200M:txtSched1_(?:LocallyExtractedTaxRateE|ImportedTaxRate)[1-8]$')


def payment_rows(root):
    for cell in root.find_all(['td', 'th']):
        if not PAYMENT.fullmatch(cell.get_text(' ', strip=True)):
            continue
        row = cell.find_parent('tr')
        if row is None:
            continue
        row['data-package-payment'] = ''
        for next_row in row.find_next_siblings('tr'):
            words = next_row.get_text(' ', strip=True)
            if PAYMENT_END.match(words):
                break
            # Some source payment tables include receipt and notice rows.
            # Put those rows in a separate copy of the source table shell.
            nested_rows = next_row.find_all('tr')
            footer = next((child for child in nested_rows if is_payment_footer(child)), None)
            if footer is not None:
                receipt = copy(next_row)
                receipt_footer = receipt.find_all('tr')[nested_rows.index(footer)]
                for payment_row in receipt_footer.find_previous_siblings('tr'):
                    payment_row.extract()
                for receipt_row in [footer, *footer.find_next_siblings('tr')]:
                    receipt_row.extract()
                next_row['data-package-payment'] = ''
                next_row.insert_after(receipt)
                break
            next_row['data-package-payment'] = ''
    for row in root.select('tr[data-package-payment] tr[data-package-payment]'):
        del row['data-package-payment']


def is_payment_footer(row):
    return PAYMENT_END.match(row.get_text(' ', strip=True))


def print_legacy_certification(root):
    for block in root.select('div.imgClass'):
        payment_artwork = block.find('img', id='frm1704:jurat')
        if not payment_artwork and not CERTIFICATION.search(block.get_text(' ', strip=True)):
            continue
        # The original print action makes these editor-hidden wrappers visible.
        style = [rule.strip() for rule in block.get('style', '').split(';') if rule.strip()]
        style = [rule for rule in style if not re.match(r'^(?:display|width)\s*:', rule, re.I)]
        if style:
            block['style'] = '; '.join(style)
        else:
            block.attrs.pop('style', None)
        table = block.find('table', recursive=False)
        if table is not None:
            table['width'] = '100%'
        if payment_artwork:
            payment_artwork['alt'] = 'Part III - Details of Payment'


def signature_fields(root, code):
    for caption, field in SIGNATURE_FIELDS.get(code, ()):
        for cell in root.find_all('td'):
            if cell.find('td') or caption not in cell.get_text(' ', strip=True):
                continue
            slot = BeautifulSoup('', 'lxml').new_tag('span', attrs={
                'id': f'frm{code}:{field}', 'class': 'packaged-signatory'
            })
            cell.insert(0, slot)
            break

def source_pages(source, code):
    if code in IMAGE_EXCISE:
        return [(source.find(id='PrintMainContent'), 'image'), (source.find(id='PrintmodalSched1'), 'image-schedule')]
    if code == '1707A':
        return [(source.find(id='Print1Content'), 'image')]
    named = [source.find(id=f'Page{number}Content') for number in range(1, 4)]
    if code == '2200ANv2018':
        named = [source.find(id='Page1'), source.find(id='Page2')]
    main = [(page, 'form') for page in named if page is not None]
    if main:
        return main
    main.append((source.find(id='formPaper'), 'form'))
    main.extend((node, 'schedule') for node in source.find_all('div')
                if any(c.startswith('printSignFooterClass') for c in node.get('class', [])))
    return main


def normalize_print_metadata(root, code):
    # These text inputs carry printed labels, not draft values.
    for field in root.find_all('input', id=FIXED_ATC_INPUTS.get(code, ())):
        field['data-package-static'] = ''
        if field.get('size'):
            field['size'] = str(max(int(field['size']), len(field['value']) + 1))
    if code == '2200Mv2018':
        for field in root.find_all('input', id=FIXED_MINERAL_RATE):
            field['data-package-static'] = ''
    if code == '1707Av2021':
        rate = root.find(id='frm1707Av2021:txtI16ApplicableTaxRate')
        if rate and rate.next_sibling and str(rate.next_sibling).strip() == '%':
            # TaxMate's formatted rate already includes its unit.
            rate.next_sibling.extract()
    if code == '2000':
        instruction = root.find(id='checkATC')
        if instruction:
            instruction.find_parent('tr').decompose()
    if code == '2000OT':
        # Stale penalty names on the source's Schedule 1 inputs collide with print binding.
        for field in root.find_all('input', id=('frm2000OT:txtSched1B', 'frm2000OT:txtSched1C')):
            field['name'] = field['id']
    if code == '2000OTv2018' and root.get('id') == 'Page2Content':
        page_label = root.find(string='Page 1')
        if page_label:
            page_label.replace_with('Page 2')
    if code == '2200Cv2018':
        for placeholder in root.select('select[id^="frm2200C:txtPg1Pt1I11"] + option[value="00"]'):
            placeholder.decompose()
    if code == '2200ANv2018':
        taxpayer_tin = root.find(id='frm2200ANv2018:txtPage2TIN')
        if taxpayer_tin:
            # The HTA joins profile segments into a single display field at runtime.
            factory = BeautifulSoup('', 'lxml')
            for index, length in enumerate((3, 3, 3, 5), 1):
                if index > 1:
                    taxpayer_tin.insert_before('-')
                taxpayer_tin.insert_before(factory.new_tag('input', attrs={
                    'id': f'frm2200ANv2018:txtPage2TIN{index}', 'maxlength': str(length),
                    'size': str(length), 'type': 'text'
                }))
            taxpayer_tin.decompose()


def artwork_destination(asset, code):
    if asset.as_posix() in SHARED_ARTWORK:
        return SHARED_ARTWORK[asset.as_posix()]
    filename = re.sub(r'[^a-z0-9.]+', '-', '-'.join(asset.parts[1:]).lower())
    return f'{FORM_ARTWORK_DIRS[code]}{filename}'


def sanitize(root, code, source_dir, decoded, artwork):
    for node in list(root.find_all(string=lambda value: isinstance(value, Comment))):
        node.extract()
    for node in list(root.find_all(True)):
        if node.attrs is None:
            continue
        classes = node.get('class', [])
        identifier = node.get('id', '')
        action = node.name == 'input' and node.get('type', '').lower() in {'button', 'hidden', 'image', 'reset', 'submit', 'file'}
        if (node.name in {'script', 'style', 'iframe', 'object', 'embed', 'button', 'link', 'noscript'} or action
            or identifier in IGNORED_IDS or 'printButtonClass' in classes
            or re.fullmatch(r'Page[1-3](?:Content)?', identifier)):
            node.decompose()
            continue
        if node.name not in SAFE_TAGS:
            node.unwrap()
            continue
        if node.name == 'a':
            node.name = 'span'
        for attr in list(node.attrs):
            if attr not in SAFE_ATTRS:
                del node[attr]
        if node.get('style'):
            style = [rule.strip() for rule in node['style'].split(';') if not UNSAFE_CSS.search(rule)]
            node['style'] = '; '.join(filter(None, style))
        if node.name != 'img':
            continue
        url = node.get('src', '').replace('\\', '/')
        if not url.startswith('../img/') or Path(url).name in APP_IMAGES:
            node.decompose()
            continue
        source_path = source_dir / url.removeprefix('../')
        if not source_path.is_file():
            matches = [path for path in source_path.parent.glob('*') if path.name.lower() == source_path.name.lower()]
            if len(matches) != 1:
                raise ValueError(f'{code}: no verified artwork for {url}')
            source_path = matches[0]
        source_bytes = source_path.read_bytes()
        if source_bytes not in decoded:
            raise ValueError(f'{source_path} differs from the 7.9.6.2 package.')
        asset = source_path.relative_to(source_dir)
        destination = artwork_destination(asset, code)
        if destination in artwork and artwork[destination] != asset.as_posix():
            raise ValueError(f'Artwork name collision at {destination}')
        artwork[destination] = asset.as_posix()
        target = Path(f'static{destination}')
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(source_bytes)
        node['src'] = destination
        if 'alt' not in node.attrs:
            node['alt'] = ''
    print_legacy_certification(root)
    if code == '2200Mv2018':
        # HTML parsers move a control written directly under tr outside its table.
        # Keep the source's locally extracted and imported fields in their original rows.
        for field in root.select('tr > input'):
            cell = BeautifulSoup('', 'lxml').new_tag('td')
            field.wrap(cell)
        # In the source, the two groups for locally extracted "Other Metallic
        # Minerals" sit after the enclosing table rather than in its last row.
        other = root.find(id='sched1ATC')
        if other:
            row = other.find_parent('tr')
            container = row.find_parent('table').find_parent('table')
            _, volume, locally_extracted = container.find_all('td', recursive=False)
            row.append(volume.extract())
            row.append(locally_extracted.extract())
    payment_rows(root)
    signature_fields(root, code)
    normalize_print_metadata(root, code)
    if code == '2000':
        for radio in root.find_all('input', id='frm2000:optSection:_2'):
            if not radio.has_attr('value'):
                radio['id'] = 'frm2000:optSection:_3'
                radio['value'] = 'C'


def import_templates(source_dir, executable):
    decoded = executable.read_bytes().translate(bytes(reversed(range(256))))
    templates = Path('src/lib/forms/business-tax/printing/packaged-print-templates')
    templates.mkdir(parents=True, exist_ok=True)
    registry = Path('src/lib/printing/legacy-print-artwork-paths.json')
    revision_prefixes = tuple(FORM_ARTWORK_DIRS.values())
    shared_paths = set(SHARED_ARTWORK.values())
    artwork = {key: value for key, value in json.loads(registry.read_text()).items()
               if not key.startswith(revision_prefixes) and key not in shared_paths}
    for code in FORM_ARTWORK_DIRS:
        resource = f'BIR-Form{code}.hta'
        raw = (source_dir / 'forms' / resource).read_bytes()
        if raw not in decoded:
            raise ValueError(f'{resource} differs from the 7.9.6.2 package.')
        source = BeautifulSoup(raw.decode('utf-8-sig'), 'lxml')
        document = BeautifulSoup('', 'lxml')
        for idx, (original, kind) in enumerate(source_pages(source, code), 1):
            if original is None:
                raise ValueError(f'{code}: missing page {idx}.')
            root = copy(original)
            sanitize(root, code, source_dir, decoded, artwork)
            page = document.new_tag('section', attrs={
                'class': 'withholding-print-page-content packaged-print-page',
                'data-source-page': str(idx), 'data-package-page': kind
            })
            paper = document.new_tag('div', id='formPaper')
            old_id = root.get('id')
            if root.name != 'table' and old_id:
                root.attrs = {'data-package-root': old_id}
            if kind.startswith('image'):
                image = root.find('img')
                left = re.search(r'left:\s*(-?\d+)px', image['style'])
                top = re.search(r'top:\s*(-?\d+)px', image['style'])
                root['style'] = f"left: {-int(left[1]) if left else 0}px; top: {-int(top[1]) if top else 0}px"
                root['class'] = 'packaged-image-coordinate-layer'
            if old_id == 'formPaper':
                paper.extend(list(root.contents))
            else:
                paper.append(root)
            document.append(page)
            page.append(paper)
        (templates / f'{code.lower()}.html').write_text(
            f'<!-- eBIRForms 7.9.6.2 {resource} SHA256 {sha256(raw).hexdigest()} -->\n'
            + document.decode(formatter='minimal') + '\n'
        )
        print(code, len(document.select('[data-source-page]')), 'sheets')
    registry.write_text(json.dumps(dict(sorted(artwork.items())), ensure_ascii=False, indent=2) + '\n')


if __name__ == '__main__':
    import_templates(Path(sys.argv[1]), Path(sys.argv[2]))
