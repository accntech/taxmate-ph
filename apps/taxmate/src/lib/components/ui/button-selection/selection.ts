import { findFirstIndex } from 'effect/Array';
import { isNone } from 'effect/Option';

type Option<T extends string> = { value: T };

type SelectionDecision<T extends string> =
	| { kind: 'ignore' }
	| {
			kind: 'snap' | 'stretch';
			value: T;
			nextIdx: number;
			fromIdx: number;
		};

type SelectionDecisionInput<T extends string> = {
	value: T | null | undefined;
	nextValue: T;
	currentIdx: number;
	options: readonly Option<T>[];
	reduceMotion: boolean;
};

export function getSelectionDecision<T extends string>({
	value,
	nextValue,
	currentIdx,
	options,
	reduceMotion
}: SelectionDecisionInput<T>): SelectionDecision<T> {
	if (nextValue === value) return { kind: 'ignore' };

	const next = findFirstIndex(options, option => option.value === nextValue);
	if (isNone(next)) return { kind: 'ignore' };

	const nextIdx = next.value;
	const snap = reduceMotion || currentIdx < 0;
	return {
		kind: snap ? 'snap' : 'stretch',
		value: nextValue,
		nextIdx,
		fromIdx: snap ? nextIdx : currentIdx
	};
}
