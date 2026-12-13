// Paper geometry is expressed in grid tracks and spans. Let the print engine
// resolve intrinsic widths and wrapping before TaxMate paginates the return.
const roles = {
	block: 'div', inline: 'span', break: 'br', softBreak: 'wbr', rule: 'hr',
	bold: 'b', italic: 'i', underline: 'u', type: 'font', label: 'label',
	paragraph: 'p', emphasis: 'em', strong: 'strong', numbered: 'ol', bullets: 'ul',
	item: 'li', center: 'center', small: 'small', superscript: 'sup', heading: 'h2',
	subheading: 'h3', term: 'dt', definition: 'dd', group: 'fieldset', reference: 'a', section: 'section'
} as const;

const attributes = {
	width: 'width', height: 'height', align: 'align', vertical: 'valign', border: 'border',
	padding: 'cellpadding', spacing: 'cellspacing', borderColor: 'bordercolor', scope: 'scope',
	face: 'face', color: 'color', size: 'size', target: 'for', start: 'start', title: 'title',
	ariaHidden: 'aria-hidden', label: 'aria-label', inputMode: 'inputmode', limit: 'maxlength',
	numbering: 'type'
} as const;

type Box = Partial<Record<keyof typeof attributes, string>> & {
	id?: string;
	classes?: string;
	style?: number;
	bind?: Record<string, string>;
	hidden?: boolean;
	noWrap?: boolean;
	disabled?: boolean;
	readOnly?: boolean;
};

type Content = { text?: string; content?: Part[] };
type Cell = Box & Content & { heading?: boolean; across?: number; down?: number };
type Row = Box & { cells: Cell[] };
type GridSection = Box & (
	| { tracks: Box[]; repeat?: number }
	| { caption: Part[] }
	| { part?: 'head' | 'foot'; rows: Row[] }
);
type Choice = { text: string; value?: string; initial?: boolean; disabled?: boolean };
type Field = Box & { name?: string | true; value?: string; checked?: boolean } & (
	| { field: 'choice'; choices: number }
	| { field: 'text' | 'date' | 'number' | 'checkbox' | 'radio' }
);
type Part = string | Field | (Box & (
	| { grid: GridSection[] }
	| { art: string; alt: string }
	| ({ role: keyof typeof roles } & Content)
));

type Resources = {
	styles: string[];
	choices: (Choice | { group: string; items: Choice[] })[][];
};
export type PaperLayout = Resources & { sheets: Part[] };
export type SchedulePaper = Resources & { bands: { section: string; index: number; content: Part[] }[] };

const attributeKeys = Object.keys(attributes) as (keyof typeof attributes)[];

export function paperRenderer(layout: Resources) {
	// Keep images, control groups and selectors isolated until the caller
	// attaches the finished fragment to its print surface.
	const doc = document.createElement('template').content.ownerDocument;

	function box<K extends keyof HTMLElementTagNameMap>(tag: K, spec: Box) {
		return format(doc.createElement(tag), spec);
	}

	function format<T extends HTMLElement>(el: T, spec: Box) {
		if (spec.id) el.id = spec.id;
		if (spec.classes) el.className = spec.classes;
		if (spec.style !== undefined) el.style.cssText = layout.styles[spec.style];
		if (spec.bind) Object.assign(el.dataset, spec.bind);
		for (const key of attributeKeys) {
			const value = spec[key];
			if (value !== undefined) el.setAttribute(attributes[key], value);
		}
		if (spec.hidden) el.hidden = true;
		if (spec.noWrap) el.setAttribute('nowrap', '');
		if (spec.disabled) el.setAttribute('disabled', '');
		if (spec.readOnly) el.setAttribute('readonly', '');
		return el;
	}

	function fill(el: HTMLElement, spec: Content) {
		if (spec.text !== undefined) el.textContent = spec.text;
		if (spec.content) el.append(...spec.content.map(render));
		return el;
	}

	function section(group: GridSection) {
		if ('caption' in group) return fill(box('caption', group), { content: group.caption });
		if ('tracks' in group) {
			const cols = box('colgroup', group);
			if (group.repeat) cols.span = group.repeat;
			cols.append(...group.tracks.map(track => box('col', track)));
			return cols;
		}
		const body = box(group.part === 'head' ? 'thead' : group.part === 'foot' ? 'tfoot' : 'tbody', group);
		for (const row of group.rows) {
			const line = box('tr', row);
			for (const cell of row.cells) {
				const slot = box(cell.heading ? 'th' : 'td', cell);
				if (cell.down !== undefined) slot.rowSpan = cell.down;
				if (cell.across) slot.colSpan = cell.across;
				line.append(fill(slot, cell));
			}
			body.append(line);
		}
		return body;
	}

	function option(choice: Choice) {
		const el = doc.createElement('option');
		el.textContent = choice.text;
		if (choice.value !== undefined) el.value = choice.value;
		if (choice.initial) el.defaultSelected = true;
		if (choice.disabled) el.disabled = true;
		return el;
	}

	function control(field: Field) {
		const name = field.name === true ? field.id : field.name;
		if (field.field === 'choice') {
			const select = box('select', field);
			if (name) select.name = name;
			for (const choice of layout.choices[field.choices]) {
				if ('group' in choice) {
					const group = doc.createElement('optgroup');
					group.label = choice.group;
					group.append(...choice.items.map(option));
					select.append(group);
				} else select.append(option(choice));
			}
			return select;
		}
		const input = box('input', field);
		input.type = field.field;
		if (name) input.name = name;
		if (field.value !== undefined) input.defaultValue = field.value;
		if (field.checked) input.defaultChecked = true;
		return input;
	}

	function render(part: Part): string | HTMLElement {
		if (typeof part === 'string') return part;
		if ('field' in part) return control(part);
		if ('grid' in part) {
			const table = box('table', part);
			table.append(...part.grid.map(section));
			return table;
		}
		if ('art' in part) {
			const image = box('img', part);
			image.src = part.art;
			image.alt = part.alt;
			return image;
		}
		return fill(format(doc.createElement(roles[part.role]), part), part);
	}

	return (parts: Part[]) => {
		const fragment = doc.createDocumentFragment();
		fragment.append(...parts.map(render));
		return fragment;
	};
}
