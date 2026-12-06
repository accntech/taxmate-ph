"""Import schedule markup from the original eBIRForms 7.9.6.2 HTAs.

Usage: python3 scripts/import-packaged-schedule-html.py EXTRACTED_DIRECTORY BIRForms.exe
Only literal markup is read from script-built rows. No HTA code is executed.
"""

import json
import re
import sys
from copy import copy
from hashlib import sha256
from pathlib import Path

from bs4 import BeautifulSoup, Comment

BASE = Path(__file__).resolve().parents[1] / "src/lib/forms/business-tax"
DOM = BeautifulSoup("", "lxml")


def rows(table):
    return [r for r in table.select("tr") if r.find_parent("table") is table]


def cells(row):
    return row.find_all(["td", "th"], recursive=False)


def literals(expression, quote):
    """Leave record values empty while retaining the markup on both sides."""
    pattern = quote + r"((?:\\.|[^" + quote + r"\\])*)" + quote
    return (
        "".join(re.findall(pattern, expression)).replace("\\'", "'").replace('\\"', '"')
    )


def literal_row(js, anchor, quote='"'):
    expr = js[js.index(anchor) + len(anchor) :]
    start = expr.index(quote + "<tr")
    end = expr.index("</tr>", start) + 6
    return BeautifulSoup(
        "<table>" + literals(expr[start:end], quote) + "</table>", "lxml"
    ).tr


def insert_cell_row(js, table_id):
    start = re.search(
        r"tbl = d.getElementById\('" + table_id + r"'\).*?row = tbl.insertRow",
        js,
        re.DOTALL,
    )
    block = js[start.end() :].split("\n\t}", 1)[0].split("tbl = d.getElementById", 1)[0]
    block = re.sub(r"(?m)^\s*//[^\n]*", "", block)
    row = DOM.new_tag("tr", attrs={"class": "dataRow"})
    for match in re.finditer(
        r"row.insertCell\(\).innerHTML\s*=\s*(.*?);[ \t]*(?:\n|$)", block, re.DOTALL
    ):
        td = DOM.new_tag("td")
        expression = match[1]
        if expression == "data":
            expression = re.search(r"var data = (.*?);\n", block)[1]
        inner = BeautifulSoup(literals(expression, '"'), "lxml").body
        td.extend(list(inner.contents))
        row.append(td)
    return row


def by_id(s, id_):
    return s.find(id=id_)


def header_rows(table):
    return [
        r
        for r in rows(table)
        if r.get_text(" ", strip=True)
        and not r.select_one("input:not([type=button]), select, textarea")
    ]


def total_rows(table):
    return [
        r
        for r in rows(table)
        if re.search(r"total|subotal", r.get_text(" ", strip=True), re.IGNORECASE)
        and r.select_one("input:not([type=button])")
    ]


def source_parts(code, title, selector, band, s, js):
    """Select native column headings, record and total rows for a printable band."""
    n = s.select(selector)[-1]
    t = n if n.name == "table" else n.find_parent("table")
    tables = n.select("table")
    if code in ("1707", "1800", "1801", "2000"):
        if n.name == "div":
            t = by_id(s, "tblSched2")
        body = t.find("tbody", id=True)
        r = literal_row(js, "$('#" + body["id"] + "').html(")
        foot = total_rows(t)
        outside = t.find_next("table")
        if outside:
            foot += total_rows(outside)
        return t, header_rows(t), r, foot, body["id"] + ".html"
    if code in ("1707A", "1707Av2021"):
        prefix = "tblModalSched" + selector[-1]
        t = by_id(s, prefix + "Header")
        r = literal_row(js, "$('#" + prefix + "Iteration').append(", "'")
        return (
            by_id(s, prefix + "Iteration"),
            rows(t),
            r,
            total_rows(by_id(s, prefix + "TotalTable")),
            prefix + "Iteration.append",
        )
    if selector.startswith("#Pg2Pt4"):
        number = selector[-4]
        prefix = selector[1:]
        t = by_id(s, prefix + "Table" + ("2nd" if band else "1st"))
        h = rows(t.find_previous("table"))
        func = js.split("function AddRow_" + prefix + "Table()", 1)[1].split(
            "\n    }", 1
        )[0]
        inner = []
        for m in re.finditer(r"(?m)^\s*cell(\d).innerHTML\s*=\s*([^\n]+)", func):
            if number == "3" or (int(m[1]) > 2) == bool(band):
                inner.append(literals(m[2], "'"))
        r = BeautifulSoup("<table>" + "".join(inner) + "</table>", "lxml").tr
        foot = (
            total_rows(by_id(s, prefix.replace("Pop", "TotalTable")))
            if band or number == "3"
            else []
        )
        return t, h, r, foot, "AddRow_" + prefix + "Table"
    if selector in ("#tblSeller", "#tblBuyer"):
        h = next(
            r
            for r in n.find_all_previous("tr")
            if len(cells(r)) == 3 and r.get_text(strip=True)
        )
        return t, [h], rows(t)[0], [], "HTA"
    if code == "1800v2018" and n.name == "input":
        r = next(
            r
            for r in n.parents
            if r.name == "tr" and r.find(id="frm1800v2018:txtDoneeTINA")
        )
        return r.find_parent("table"), [r.find_previous_sibling("tr")], r, [], "HTA"
    if code == "1801v2018":
        return (
            t,
            header_rows(t),
            insert_cell_row(js, n["id"]),
            total_rows(t),
            n["id"] + ".insertRow",
        )
    if not code.startswith("2200"):
        r = n.find("tr")
        external_totals = {
            ("1800v2018", "#tblSchedA"): "frm1800v2018:schedA:txtTotalPayment1",
            ("1800v2018", "#tblSchedB2"): "frm1800v2018:schedB2:txtTotal",
            ("2000v2018", "#tblSched1"): "frm2000:sched1:txtTotalDue1",
            ("2000v2018", "#tblSched2"): "frm2000:sched2:txtTotalPayment1",
            ("2000v2018", "#tblSched3"): "frm2000:sched3:txtTotalPayment1",
            ("2000v2018", "#tblSched4"): "frm2000:sched4:txtTotalRemittance1",
            ("2000OTv2018", "#tblSched1A1"): "frm2000OT:sched1A:txtFMVTotal",
        }
        total_id = external_totals.get((code, selector))
        foot = [by_id(s, total_id).find_parent("tr")] if total_id else []
        return t, header_rows(t), r, foot, "HTA"
    if selector == "#modalSched1":
        t = tables[1 if code == "2200S" else 0]
        head_ranges = {
            "2200A": (2, 4),
            "2200AN": (2, 4),
            "2200T": (2, 4),
            "2200S": (2, 3),
            "2200M": (2, 5),
            "2200P": (2, 5),
        }
        a, b = head_ranges[code]
        h = rows(t)[a:b]
        if code == "2200AN":
            r = literal_row(js, "function dataATCList1(")
            t = by_id(s, "tempATCListx1")
            origin = "dataATCList1"
        elif code == "2200M":
            r = rows(t)[5]
            origin = "HTA"
        else:
            r = (by_id(s, "frm" + code + "additionalSched1") or tables[4]).find_all(
                "tr"
            )[-1]
            origin = "HTA"
        return t, h, r, total_rows(tables[-1]), origin
    if code in ("2200Av2020", "2200Tv2020"):
        t = tables[4 if selector == "#Page2Content" else 3]
        # Additional records belong in the form's unmerged 'Others (specify)' grid.
        if code == "2200Av2020":
            r = rows(by_id(s, "frm2200Av2020additionalSched1"))[1]
        else:
            extra = s.select_one("#Page3Content").select("table")[3]
            r = rows(extra)[24]
        tax = by_id(s, "frm" + code + ":txtSched1_TotalDue")
        foot = [tax.find_parent("tr")] if selector == "#Page3Content" else []
        return t, rows(t)[:3], r, foot, "HTA Others (specify)"
    if code == "2200ANv2018":
        if "1C" in title:
            r = by_id(s, "frm2200ANv2018:txtSchedule1C").find_parent("tr")
            return t, [], r, [], "HTA"
        total_id = "frm2200ANv2018:txtBasicExciseTaxDue" + (
            "NonEssentialGoods" if "1B" in title else ""
        )
        return t, rows(t)[:2], rows(t)[2], [by_id(s, total_id).find_parent("tr")], "HTA"
    if code == "2200Cv2018":
        return (
            tables[10],
            [rows(tables[i])[0] for i in (2, 3, 6)],
            rows(tables[10])[0],
            total_rows(tables[20]),
            "HTA",
        )
    if code == "2200Mv2018":
        if not band:
            t = tables[4]
        return (
            t,
            rows(t)[:1],
            rows(t)[2],
            [by_id(s, "frm2200M:TotalExciseTaxDue").find_parent("tr")] if band else [],
            "HTA",
        )
    if code == "2200Pv2020":
        return (
            t,
            rows(t)[:1],
            rows(t)[1],
            [by_id(s, "frm2200P:txtSched1TotalTaxDue").find_parent("tr")],
            "HTA",
        )
    raise ValueError(code)


def slots_for(row, code, key, band, count):
    direct = cells(row)
    if code in ("1707v2018", "1707v2021") and key.startswith("Schedule"):
        if not band:
            return [direct[0].span, direct[0].input, *direct[1 : count - 1]]
        return direct[:count]
    if code == "2200ANv2018" and "1C" in key:
        return [direct[-1]]
    if code == "1800v2018" and "Donees" in key:
        return [c.find("input").find_parent("td") for c in direct]
    if code in ("2200Mv2018", "2200Pv2020"):
        # These sources nest subcolumn tables inside the parent amount cell.
        return [c for c in row.select("td") if not c.find("td")]
    if len(direct) == count:
        return direct
    return [
        c
        for c in direct
        if c.select_one(
            "input:not([type=checkbox]):not([type=button]):not([type=hidden]),select,textarea"
        )
    ]


def make_template(code, key, selector, band, count, s, js):
    original, h, r, f, origin = source_parts(code, key, selector, band, s, js)
    native_body = r.find_parent("table") if origin.startswith("HTA") else original
    record_source = r
    r = copy(r)
    slots = slots_for(r, code, key, band, count)
    if len(slots) != count:
        raise ValueError(
            f"{code} {key} band {band}: {len(slots)} slots for {count} columns"
        )
    for i, slot in enumerate(slots):
        if slot.name == "input":
            wrapper = DOM.new_tag("span")
            slot.wrap(wrapper)
            slot = wrapper
        slot["data-package-column"] = str(i)
    r["data-package-row"] = ""
    fragment = DOM.new_tag("div")
    owners = {}

    def add_rows(owner, source_group, section, marker, items):
        table = owners.get(id(owner))
        if table is None:
            table = DOM.new_tag("table", attrs=copy(owner.attrs))
            owners[id(owner)] = table
            fragment.append(table)
        table[marker] = ""
        group = table.find(section, recursive=False)
        if group is None:
            group = DOM.new_tag(section)
            if source_group is not None and source_group.name in (
                "tbody",
                "thead",
                "tfoot",
            ):
                group.attrs = copy(source_group.attrs)
            table.append(group)
        group.extend(copy(item) for item in items)

    for row in h:
        add_rows(
            row.find_parent("table"), row.parent, "thead", "data-package-header", [row]
        )
    group = record_source.parent
    if origin.endswith(".html"):
        group = by_id(s, origin.split(".")[0])
    add_rows(native_body, group, "tbody", "data-package-table", [r])
    for row in f:
        add_rows(
            row.find_parent("table"), row.parent, "tfoot", "data-package-footer", [row]
        )
    # Source footers often live in a sibling table with a different physical
    # column count. Their numeric controls occupy the trailing logical columns.
    amounts = fragment.select(
        "tfoot input:not([type=button]):not([type=checkbox]):not([type=hidden])"
    )
    for i, control in enumerate(amounts, count - len(amounts)):
        holder = control.find_parent("td")
        holder["data-package-total"] = str(
            3 if control.get("id") == "frm2000:sched4:txtTotalRemittance1" else i
        )
        holder["data-package-total-field"] = control.get("id", "")
    for node in list(fragment.find_all(string=lambda text: isinstance(text, Comment))):
        node.extract()
    for node in fragment.select(
        "script,style,object,iframe,link,img,input[type=button],input[type=checkbox],input[type=hidden]"
    ):
        node.decompose()
    for node in fragment.find_all(True):
        for attr in list(node.attrs):
            if attr not in (
                "data-package-header",
                "data-package-table",
                "data-package-footer",
                "data-package-column",
                "data-package-row",
                "data-package-total",
                "data-package-total-field",
                "id",
                "name",
                "class",
                "align",
                "valign",
                "width",
                "height",
                "cellspacing",
                "cellpadding",
                "border",
                "rowspan",
                "colspan",
                "size",
                "type",
                "value",
                "style",
                "face",
                "color",
                "bgcolor",
            ):
                del node[attr]
        if re.search(
            r"url\s*\(|expression\s*\(|behavior\s*:|@import|[\\<>]",
            node.get("style", ""),
            re.IGNORECASE,
        ):
            del node["style"]
    template = DOM.new_tag(
        "template",
        attrs={
            "data-section": key,
            "data-band": str(band),
            "data-source-selector": selector,
            "data-source-row": origin,
        },
    )
    template.extend(list(fragment.contents))
    return template


def main(extracted, exe):
    decoded = exe.read_bytes().translate(bytes(reversed(range(256))))
    dest = BASE / "printing" / "packaged-schedule-templates"
    dest.mkdir(exist_ok=True)
    for mapping in sorted((BASE / "packaged-data").glob("packaged-*-schedules.json")):
        for code, layouts in json.loads(mapping.read_text()).items():
            if not layouts:
                continue
            filename = "BIR-Form" + code + ".hta"
            raw = (extracted / "forms" / filename).read_bytes()
            if raw not in decoded:
                raise ValueError(f"Unverified source {filename}")
            js = raw.decode("utf-8-sig")
            s = BeautifulSoup(js, "lxml")
            out = [
                f"<!-- eBIRForms 7.9.6.2 {filename} SHA256 {sha256(raw).hexdigest()} -->"
            ]
            for key, layout in layouts.items():
                for i, columns in enumerate(layout.get("bands", [layout["columns"]])):
                    selector = (layout.get("bandSources") or [layout["source"]] * 2)[i]
                    out.append(
                        str(make_template(code, key, selector, i, len(columns), s, js))
                    )
            (dest / (code.lower() + ".html")).write_text("\n".join(out) + "\n")
            print(code, len(out) - 1)


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))
