import { describe, expect, it } from 'vitest';

import { shouldCloseForAutocompletePointerTarget, shouldShowAutocompleteDropdown } from '#lib/components/ui/autocomplete/helpers.ts';
import { getSelectionDecision } from '#lib/components/ui/button-selection/selection.ts';
import { cloneFilterValues, filterPatch, toggleFilterValue, type FilterDescriptor } from '#lib/components/ui/filter-menu/filter-types.ts';
import { calendarMonths, monthNumber, splitMonthYear } from '#lib/components/ui/month-year-input/month-year.ts';
import { shouldPreventNumberPaste } from '#lib/components/ui/number-input/helpers.ts';
import { numberInputError } from '#lib/components/ui/number-input/number.ts';
import { buildPaginationItems } from '#lib/components/ui/pagination/helpers.ts';
import { getScrollFadeState } from '#lib/components/ui/picker-list/helpers.ts';
import {
	appendTypeahead, matchingTypeaheadIndex, nextOptionScrollTop, shouldCloseForPointerTarget
} from '#lib/components/ui/select/helpers.ts';
import {
	backspaceDigitBuffer, digitBufferIsComplete, formatTimeValue, pad2, parseTimeValue
} from '#lib/components/ui/time-input/helpers.ts';
import { formatTinValue as formatLegacyTin, getTinDigits as getLegacyDigits } from '#lib/components/ui/tin-input/helpers.ts';
import { formatTinValue, getTinDigits, splitTinSegments } from '#lib/components/ui/tin-input/tin.ts';
import { keyboardListAction } from '#lib/components/ui/utils/keyboard-list.ts';

describe('partial input helpers', () => {
	it('keeps month-year fractions, empty segments and fixed-month behavior', () => {
		expect(calendarMonths).toHaveLength(12);
		expect(monthNumber(0)).toBe('01');
		expect(monthNumber(11)).toBe('12');
		expect(splitMonthYear('03 / 2026', '')).toEqual({ month: '03', year: '2026' });
		expect(splitMonthYear('/20', '')).toEqual({ month: '', year: '20' });
		expect(splitMonthYear('032026', '')).toEqual({ month: '03', year: '2026' });
		expect(splitMonthYear('foo', '')).toEqual({ month: '', year: '' });
		expect(splitMonthYear('20  26', '12')).toEqual({ month: '12', year: '2026' });
	});

	it('keeps distinct TIN lookup and editing behavior', () => {
		expect(getLegacyDigits('A 001-234-567-1234567')).toBe('00123456712345');
		expect(getTinDigits(null)).toBe('');
		expect(formatLegacyTin('001234567')).toBe('001-234-567-000');
		expect(formatLegacyTin('00123456712345')).toBe('001-234-567-12345');
		expect(formatTinValue('001234567')).toBe('001-234-567');
		expect(formatTinValue('0012')).toBe('001-2');
		expect(splitTinSegments('001--567-12345')).toEqual(['001', '', '567', '12345']);
		expect(splitTinSegments('001234567')).toEqual(['001', '234', '567', '']);
	});

	it('preserves 12-hour display, 24-hour write and editing boundaries', () => {
		expect(parseTimeValue('00:01')).toEqual({ hour12: '12', minute: '01', period: 'AM' });
		expect(parseTimeValue('12:30')).toEqual({ hour12: '12', minute: '30', period: 'PM' });
		expect(parseTimeValue(' 23:59 ')).toEqual({ hour12: '11', minute: '59', period: 'PM' });
		expect(parseTimeValue('24:00')).toBeNull();
		expect(parseTimeValue(null)).toBeNull();
		expect(formatTimeValue('12', '3', 'AM')).toBe('00:03');
		expect(formatTimeValue('12', '3', 'PM')).toBe('12:03');
		expect(formatTimeValue('1', null, 'PM')).toBeNull();
		expect(pad2(5)).toBe('05');
		expect(digitBufferIsComplete('hour', '1')).toBe(false);
		expect(digitBufferIsComplete('hour', '2')).toBe(true);
		expect(digitBufferIsComplete('minute', '5')).toBe(false);
		expect(digitBufferIsComplete('minute', '6')).toBe(true);
		expect(digitBufferIsComplete('minute', '05')).toBe(true);
		expect(backspaceDigitBuffer('')).toEqual({ shouldRetreat: true, nextValue: null });
		expect(backspaceDigitBuffer('1')).toEqual({ shouldRetreat: false, nextValue: null });
		expect(backspaceDigitBuffer('12')).toEqual({ shouldRetreat: false, nextValue: '1' });
	});

	it('validates numeric text and paste without coercing the typed input', () => {
		expect(numberInputError('')).toBe('');
		expect(numberInputError('2.0')).toBe('Enter a whole number.');
		expect(numberInputError('Infinity', { decimal: true })).toBe('Enter a valid number.');
		expect(numberInputError('9'.repeat(400))).toBe('Enter a whole number.');
		expect(numberInputError('-01')).toBe('');
		expect(numberInputError('2.062', { decimal: true })).toBe('');
		expect(numberInputError('1', { min: 2 })).toBe('Enter a number of 2 or more.');
		expect(numberInputError('3', { max: 2 })).toBe('Enter a number of 2 or less.');
		expect(shouldPreventNumberPaste('', /^\d+$/)).toBe(false);
		expect(shouldPreventNumberPaste(' 001 ', /^\d+$/)).toBe(false);
		expect(shouldPreventNumberPaste('1x', /^\d+$/)).toBe(true);
	});
});

describe('selection metadata helpers', () => {
	it('preserves select typeahead order, disabled entries and keyboard scroll', () => {
		const options = [{ label: 'Alpha' }, { label: 'ALPINE', disabled: true }, { label: 'Beta' }];
		expect(matchingTypeaheadIndex(options, 'AL', 0)).toBe(0);
		expect(matchingTypeaheadIndex(options, 'be', -1)).toBe(2);
		expect(matchingTypeaheadIndex(options, 'z', 0)).toBe(-1);
		expect(matchingTypeaheadIndex([], 'be', -1)).toBe(-1);
		expect(appendTypeahead('Hi', 'A')).toBe('hia');
		expect(nextOptionScrollTop({ scrollTop: 20, clientHeight: 10 }, { top: 10, bottom: 15 })).toBe(10);
		expect(nextOptionScrollTop({ scrollTop: 20, clientHeight: 10 }, { top: 25, bottom: 36 })).toBe(26);
		expect(nextOptionScrollTop({ scrollTop: 20, clientHeight: 10 }, { top: 22, bottom: 27 })).toBe(20);
	});

	it('closes a live pointer target only when it is outside all popup containers', () => {
		const target = {} as Node;
		const inside = { contains: (item: Node) => item === target };
		const outside = { contains: () => false };
		expect(shouldCloseForPointerTarget(null, [outside])).toBe(false);
		expect(shouldCloseForPointerTarget(target, [outside, null])).toBe(true);
		expect(shouldCloseForPointerTarget(target, [outside, inside])).toBe(false);
		expect(shouldCloseForAutocompletePointerTarget(target, { container: inside, popover: outside })).toBe(false);
		expect(shouldCloseForAutocompletePointerTarget(target, { container: outside, popover: outside })).toBe(true);
		expect(shouldCloseForAutocompletePointerTarget(null, { container: null, popover: null })).toBe(false);
		expect(shouldShowAutocompleteDropdown(' ')).toBe(false);
		expect(shouldShowAutocompleteDropdown(' A ')).toBe(true);
	});

	it('isolates filter drafts and distinguishes single and multiple selections', () => {
		const multi: FilterDescriptor = { id: 'state', label: 'State', mode: 'multi', options: [] };
		const single: FilterDescriptor = { id: 'year', label: 'Year', mode: 'single', options: [] };
		const original = { state: ['draft'], unused: 'x' };
		const clone = cloneFilterValues([multi, single], original);
		expect(clone).toEqual({ state: ['draft'], year: null });
		expect(clone.state).not.toBe(original.state);
		expect(filterPatch(single, clone)).toEqual({ year: null });
		expect(filterPatch(multi, clone).state).not.toBe(clone.state);
		expect(toggleFilterValue(multi, 'invalid draft', 'ready')).toEqual(['ready']);
		expect(toggleFilterValue(multi, ['ready', 'draft', 'ready'], 'ready')).toEqual(['draft']);
		expect(toggleFilterValue(single, '2025', '2026')).toBe('2026');
		expect(toggleFilterValue(single, '2026', '2026')).toBeNull();
		expect(toggleFilterValue({ ...single, required: true }, '2026', '2026')).toBe('2026');
	});

	it('handles segment selection, scroll affordances and absent pagination pages', () => {
		const input = { value: 'a', nextValue: 'b', currentIdx: 0, options: [{ value: 'a' }, { value: 'b' }], reduceMotion: false };
		expect(getSelectionDecision(input)).toEqual({ kind: 'stretch', value: 'b', nextIdx: 1, fromIdx: 0 });
		expect(getSelectionDecision({ ...input, reduceMotion: true })).toEqual({ kind: 'snap', value: 'b', nextIdx: 1, fromIdx: 1 });
		expect(getSelectionDecision({ ...input, nextValue: 'z' })).toEqual({ kind: 'ignore' });
		expect(getSelectionDecision({ ...input, nextValue: 'a' })).toEqual({ kind: 'ignore' });
		expect(getScrollFadeState({ scrollTop: 0, scrollHeight: 100, clientHeight: 100 })).toEqual({ top: 'off', bottom: 'off' });
		expect(getScrollFadeState({ scrollTop: 25, scrollHeight: 100, clientHeight: 30 })).toEqual({ top: 'on', bottom: 'on' });
		expect(getScrollFadeState({ scrollTop: 70, scrollHeight: 100, clientHeight: 30 })).toEqual({ top: 'on', bottom: 'off' });
		expect(buildPaginationItems(1, 0)).toEqual([]);
		expect(buildPaginationItems(9, 10)).toEqual([1, '…', 8, 9, 10]);
		expect(buildPaginationItems(5, 10)).toEqual([1, '…', 4, 5, 6, '…', 10]);
		expect(keyboardListAction('ArrowDown')).toBe('next');
		expect(keyboardListAction(' ')).toBe('select');
		expect(keyboardListAction('Escape')).toBe('close');
		expect(keyboardListAction('Tab')).toBe('tab');
		expect(keyboardListAction('a')).toBe('none');
	});
});
