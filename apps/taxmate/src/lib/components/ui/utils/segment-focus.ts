import { get } from 'effect/Array';
import { isSome } from 'effect/Option';

export function createSegmentFocus<TSegment extends string>(
	order: readonly TSegment[],
	elFor: (segment: TSegment) => HTMLElement | undefined
) {
	function focus(segment: TSegment) {
		elFor(segment)?.focus();
	}

	function focusAdjacent(segment: TSegment, offset: number) {
		const adjacent = get(order, order.indexOf(segment) + offset);
		if (isSome(adjacent)) focus(adjacent.value);
	}

	function advanceFrom(segment: TSegment) {
		focusAdjacent(segment, 1);
	}

	function retreatFrom(segment: TSegment) {
		focusAdjacent(segment, -1);
	}

	return { focus, advanceFrom, retreatFrom };
}
