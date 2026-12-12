import { onDestroy } from 'svelte';

type Position = { left: number; top: number; width: number; height: number };
type DropPoint = { pointerY: number; startY: number; cardCenter: number; rowCenter: number };

type ScheduleReorderOptions<Row, Id> = {
	list: () => HTMLElement | undefined;
	rows: () => readonly Row[];
	rowId: (row: Row) => Id;
	canStart: () => boolean;
	isBeforeRow: (point: DropPoint) => boolean;
	onMove: (from: number, to: number) => void;
};

function restingRect(node: Element) {
	const rect = node.getBoundingClientRect();
	const transform = getComputedStyle(node).transform;
	if (!transform || transform === 'none') return rect;
	const { m41, m42 } = new DOMMatrixReadOnly(transform);
	return new DOMRect(rect.left - m41, rect.top - m42, rect.width, rect.height);
}

export function createScheduleReorder<Row, Id extends string | number>({
	list, rows, rowId, canStart, isBeforeRow, onMove
}: ScheduleReorderOptions<Row, Id>) {
	let pointer: {
		id: number;
		row: Id;
		startY: number;
		offset: number;
		bounds: DOMRect;
		centers: { row: Id; center: number }[];
	} | null = null;
	let dragging = $state<Id | null>(null);
	let position = $state.raw<Position | null>(null);
	let previewRows = $state.raw<Row[] | null>(null);

	function start(event: PointerEvent, row: Row) {
		const element = list();
		const currentRows = rows();
		if (!element || !canStart() || currentRows.length < 2 || event.button !== 0 || !event.isPrimary || pointer) return;

		const grip = event.currentTarget as HTMLButtonElement;
		if (grip.matches(':disabled')) return;
		event.preventDefault();
		grip.focus({ preventScroll: true });
		const item = Array.from(element.children).find(child => child.contains(grip));
		if (!item) return;
		const bounds = item.getBoundingClientRect();
		pointer = {
			id: event.pointerId,
			row: rowId(row),
			startY: event.clientY,
			offset: event.clientY - bounds.top,
			bounds,
			centers: Array.from(element.children, (child, index) => {
				const rect = restingRect(child);
				return { row: rowId(currentRows[index]), center: rect.top + rect.height / 2 };
			})
		};
		element.setPointerCapture(event.pointerId);
	}

	function preview(event: PointerEvent) {
		const session = pointer;
		if (!session || session.id !== event.pointerId) return;
		if (dragging === null && Math.abs(event.clientY - session.startY) < 5) return;

		event.preventDefault();
		dragging = session.row;
		const { left, width, height } = session.bounds;
		const top = event.clientY - session.offset;
		position = { left, top, width, height };

		const currentRows = rows();
		const source = currentRows.find(row => rowId(row) === session.row);
		if (source === undefined) return;
		const next = currentRows.filter(row => rowId(row) !== session.row);
		const target = session.centers.filter(point => point.row !== session.row).findIndex(point =>
			isBeforeRow({ pointerY: event.clientY, startY: session.startY, cardCenter: top + height / 2, rowCenter: point.center })
		);
		next.splice(target === -1 ? next.length : target, 0, source);
		const previous = previewRows;
		if (!previous || next.length !== previous.length || next.some((row, index) => rowId(row) !== rowId(previous[index]))) {
			previewRows = next;
		}
	}

	function finish(event: PointerEvent) {
		const element = list();
		const session = pointer;
		if (!element || !session || event.pointerId !== session.id) return;

		const from = rows().findIndex(row => rowId(row) === session.row);
		const to = previewRows?.findIndex(row => rowId(row) === session.row) ?? from;
		const bounds = element.getBoundingClientRect();
		const inside = event.clientX >= bounds.left && event.clientX <= bounds.right
			&& event.clientY >= bounds.top - 24 && event.clientY <= bounds.bottom + 24;
		cancel();
		if (inside && from !== to) onMove(from, to);
	}

	function cancel() {
		const session = pointer;
		pointer = null;
		dragging = null;
		position = null;
		previewRows = null;
		const element = list();
		if (session && element?.hasPointerCapture(session.id)) element.releasePointerCapture(session.id);
	}

	function cancelOnEscape(event: KeyboardEvent) {
		if (!pointer || event.key !== 'Escape') return false;
		event.preventDefault();
		cancel();
		return true;
	}

	function keydown(event: KeyboardEvent, index: number) {
		if (pointer || !['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
		event.preventDefault();
		const target = event.key === 'Home' ? 0 : event.key === 'End' ? rows().length - 1 : index + (event.key === 'ArrowUp' ? -1 : 1);
		onMove(index, target);
	}

	onDestroy(cancel);

	return {
		get dragging() { return dragging; },
		get position() { return position; },
		get previewRows() { return previewRows; },
		start, preview, finish, cancel, cancelOnEscape, keydown
	};
}

export function attachScheduleDragPreview(node: HTMLElement) {
	document.body.appendChild(node);
	return () => node.remove();
}
