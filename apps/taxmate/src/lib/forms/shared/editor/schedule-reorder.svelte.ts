import { onDestroy } from 'svelte';

type Position = { left: number; top: number; width: number; height: number };
type DropPoint = { pointerY: number; startY: number; cardCenter: number; rowCenter: number };

type ScheduleReorderOptions<Row, Id> = {
	list: () => HTMLElement | undefined;
	scrollContainer?: () => HTMLElement | undefined;
	scrollTopInset?: () => number;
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
	list, scrollContainer, scrollTopInset, rows, rowId, canStart, isBeforeRow, onMove
}: ScheduleReorderOptions<Row, Id>) {
	let pointer: {
		id: number;
		row: Id;
		startY: number;
		startOffset: number;
		lastY: number;
		offset: number;
		bounds: DOMRect;
		centers: { row: Id; centerOffset: number }[];
	} | null = null;
	let scrollFrame: number | null = null;
	let dragging = $state<Id | null>(null);
	let position = $state.raw<Position | null>(null);
	let previewRows = $state.raw<Row[] | null>(null);

	function stopAutoScroll() {
		if (scrollFrame !== null) {
			cancelAnimationFrame(scrollFrame);
			scrollFrame = null;
		}
	}

	function computeScrollStep(clientY: number) {
		const container = scrollContainer?.();
		if (!container) return 0;
		const rect = container.getBoundingClientRect();
		const topEdge = Math.max(0, rect.top + (scrollTopInset?.() ?? 0));
		const bottomEdge = Math.min(window.innerHeight, rect.bottom);
		const visibleHeight = bottomEdge - topEdge;
		if (visibleHeight <= 0) return 0;
		const zone = Math.min(56, visibleHeight / 3);
		if (clientY < topEdge + zone && container.scrollTop > 0) {
			const ratio = Math.min(1, Math.max(0.15, (topEdge + zone - clientY) / zone));
			return -Math.ceil(ratio * 14);
		}
		const maxScroll = container.scrollHeight - container.clientHeight;
		if (clientY > bottomEdge - zone && container.scrollTop < maxScroll) {
			const ratio = Math.min(1, Math.max(0.15, (clientY - (bottomEdge - zone)) / zone));
			return Math.ceil(ratio * 14);
		}
		return 0;
	}

	function updatePreview(clientY: number) {
		const element = list();
		const session = pointer;
		if (!element || !session) return;

		dragging = session.row;
		const { left, width, height } = session.bounds;
		const top = clientY - session.offset;
		position = { left, top, width, height };

		const currentRows = rows();
		const source = currentRows.find(row => rowId(row) === session.row);
		if (source === undefined) return;
		const listTop = element.getBoundingClientRect().top;
		const startY = listTop + session.startOffset;
		const next = currentRows.filter(row => rowId(row) !== session.row);
		const target = session.centers.filter(point => point.row !== session.row).findIndex(point =>
			isBeforeRow({
				pointerY: clientY,
				startY,
				cardCenter: top + height / 2,
				rowCenter: listTop + point.centerOffset
			})
		);
		next.splice(target === -1 ? next.length : target, 0, source);
		const previous = previewRows;
		if (!previous || next.length !== previous.length || next.some((row, index) => rowId(row) !== rowId(previous[index]))) {
			previewRows = next;
		}
	}

	function tickAutoScroll() {
		scrollFrame = null;
		const session = pointer;
		const container = scrollContainer?.();
		if (!session || dragging === null || !container) return;

		const step = computeScrollStep(session.lastY);
		if (step === 0) return;

		const before = container.scrollTop;
		container.scrollTop = before + step;
		if (container.scrollTop !== before) {
			updatePreview(session.lastY);
			scrollFrame = requestAnimationFrame(tickAutoScroll);
		}
	}

	function scheduleAutoScroll() {
		if (!pointer || dragging === null) {
			stopAutoScroll();
			return;
		}
		if (computeScrollStep(pointer.lastY) !== 0) {
			if (scrollFrame === null) scrollFrame = requestAnimationFrame(tickAutoScroll);
		} else {
			stopAutoScroll();
		}
	}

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
		const listTop = element.getBoundingClientRect().top;
		pointer = {
			id: event.pointerId,
			row: rowId(row),
			startY: event.clientY,
			startOffset: event.clientY - listTop,
			lastY: event.clientY,
			offset: event.clientY - bounds.top,
			bounds,
			centers: Array.from(element.children, (child, index) => {
				const rect = restingRect(child);
				return { row: rowId(currentRows[index]), centerOffset: rect.top - listTop + rect.height / 2 };
			})
		};
		element.setPointerCapture(event.pointerId);
	}

	function preview(event: PointerEvent) {
		const session = pointer;
		if (!session || session.id !== event.pointerId) return;
		session.lastY = event.clientY;
		if (dragging === null && Math.abs(event.clientY - session.startY) < 5) return;

		event.preventDefault();
		updatePreview(event.clientY);
		scheduleAutoScroll();
	}

	function syncScroll() {
		if (!pointer || dragging === null) return;
		updatePreview(pointer.lastY);
	}

	function finish(event: PointerEvent) {
		const element = list();
		const session = pointer;
		if (!element || !session || event.pointerId !== session.id) return;

		const from = rows().findIndex(row => rowId(row) === session.row);
		const to = previewRows?.findIndex(row => rowId(row) === session.row) ?? from;
		const bounds = (scrollContainer?.() ?? element).getBoundingClientRect();
		const margin = scrollContainer ? 48 : 24;
		const inside = event.clientX >= bounds.left - margin && event.clientX <= bounds.right + margin
			&& event.clientY >= bounds.top - margin && event.clientY <= bounds.bottom + margin;
		cancel();
		if (inside && from !== to) onMove(from, to);
	}

	function cancel() {
		stopAutoScroll();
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
		start, preview, syncScroll, finish, cancel, cancelOnEscape, keydown
	};
}

export function attachScheduleDragPreview(node: HTMLElement) {
	document.body.appendChild(node);
	return () => node.remove();
}
