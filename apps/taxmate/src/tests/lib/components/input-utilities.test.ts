import { afterEach, describe, expect, it, vi } from 'vitest';

import { clampCurrencyValue, parseCurrencyValue } from '#lib/components/ui/currency-input/helpers.ts';
import {
	commitCurrencyInput, currencyInputError, formatCurrencyInput, normalizeCurrencyInput, roundWholePeso
} from '#lib/components/ui/currency-input/currency.ts';
import {
	addMonths, addYears, clampIso, daysInMonth, firstWeekdayOfMonth, formatIso, isWithin, parseIso
} from '#lib/components/ui/date-input/date-arithmetic.ts';
import { monthNames, weekdayNames } from '#lib/components/ui/date-input/date-locale-names.ts';
import {
	containDatePopoverTab, datePopoverIntro, datePopoverOutro, focusDatePopover, getPopoverPortalParent, pickSide, place
} from '#lib/components/ui/date-input/date-popover.ts';
import {
	DATE_PRESETS, dateRangeChipValue, getDatePresetRange, isValidIsoDate
} from '#lib/components/ui/date-range-filter/date-presets.ts';

afterEach(() => vi.useRealTimers());

describe('input arithmetic', () => {
	it('distinguishes blank, invalid, precise and over-limit amounts', () => {
		expect(normalizeCurrencyInput('   ')).toBe('');
		expect(formatCurrencyInput('    ')).toBe('    ');
		expect(commitCurrencyInput('   ')).toBe('');
		expect(normalizeCurrencyInput('₱')).toBeNull();
		expect(normalizeCurrencyInput('9'.repeat(400))).toBeNull();
		expect(normalizeCurrencyInput('₱ (1,234.567)', true)).toBe('-1234.567');
		expect(normalizeCurrencyInput('(.09)', true)).toBe('-0.09');
		expect(normalizeCurrencyInput('(1,000)')).toBeNull();
		expect(commitCurrencyInput('1.005')).toBe('1.005');
		expect(formatCurrencyInput('1.005')).toBe('1.01');
		expect(roundWholePeso(-0.25)).toBe(0);
		expect(currencyInputError('1,00', true)).toContain('or -1,234.56');
		expect(currencyInputError('-1')).toContain('zero or greater');
		expect(currencyInputError('   ')).toBe('');
	});

	it('preserves the lenient read-only parser and configured clamping precedence', () => {
		expect(parseCurrencyValue('₱ -1,234.50')).toBe(-1234.5);
		expect(parseCurrencyValue('ab 123x')).toBe(123);
		for (const value of ['', '-', '.', '--5', '9'.repeat(400)]) {
			expect(parseCurrencyValue(value)).toBeNull();
		}
		expect(clampCurrencyValue(4, {})).toBe(4);
		expect(clampCurrencyValue(4, { min: 8, max: 2 })).toBe(8);
		expect(clampCurrencyValue(12, { min: 8, max: 10 })).toBe(10);
	});

	it('preserves date rollover and inclusive comparisons without coercing incomplete dates', () => {
		expect(parseIso('2024-02-29')).toEqual({ y: 2024, m: 2, d: 29 });
		for (const value of ['2023-02-29', '2024-00-10', '2024-13-10', '2024-02-00', '2024-2-01', '']) {
			expect(parseIso(value)).toBeNull();
		}
		expect(parseIso(undefined as unknown as string)).toBeNull();
		expect(daysInMonth(2024, 2)).toBe(29);
		expect(daysInMonth(2025, 2)).toBe(28);
		expect(formatIso(72, 2, 3)).toBe('0072-02-03');
		expect(firstWeekdayOfMonth(2024, 1)).toBe(1);
		expect(addMonths(2026, 1, -1)).toEqual({ y: 2025, m: 12 });
		expect(addMonths(2026, 12, 1)).toEqual({ y: 2027, m: 1 });
		expect(addYears(2026, 12, -1)).toEqual({ y: 2025, m: 12 });
		expect(isWithin('2026-01-01', '2026-01-01', '2026-12-31')).toBe(true);
		expect(isWithin('2025-01-01', '2026-01-01')).toBe(false);
		expect(isWithin('2025-01-01', undefined, '2024-12-31')).toBe(false);
		expect(clampIso('2025-01-01', '2026-01-01')).toBe('2026-01-01');
		expect(clampIso('2026-01-01', undefined, '2025-12-31')).toBe('2025-12-31');
		expect(clampIso('2026-01-01')).toBe('2026-01-01');
	});
});

describe('date presentation and overflow', () => {
	it('preserves all date presets, localized label caches and filter chips', () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date(2024, 2, 1, 15));
		expect(DATE_PRESETS.map(({ key }) => getDatePresetRange(key))).toEqual([
			{ from: '2024-03-01', to: '2024-03-01' },
			{ from: '2024-02-29', to: '2024-02-29' },
			{ from: '2024-02-24', to: '2024-03-01' },
			{ from: '2024-02-01', to: '2024-03-01' },
			{ from: '2024-03-01', to: '2024-03-01' },
			{ from: '2024-02-01', to: '2024-02-29' }
		]);
		expect(getDatePresetRange('yesterday', new Date(2026, 0, 1))).toEqual({ from: '2025-12-31', to: '2025-12-31' });
		expect(isValidIsoDate('2024-02-29')).toBe(true);
		expect(isValidIsoDate('2025-02-29')).toBe(false);
		expect(isValidIsoDate('2025-3-09')).toBe(false);
		expect(monthNames('en-PH')).toHaveLength(12);
		expect(monthNames('en-PH')).toBe(monthNames('en-PH'));
		const sunday = weekdayNames('en-PH', 0);
		expect(weekdayNames('en-PH', 1)).toEqual([...sunday.slice(1), sunday[0]]);
		expect(dateRangeChipValue({ from: 'A', to: 'A' })).toBe('A');
		expect(dateRangeChipValue({ from: 'a', to: 'b', format: value => value.toUpperCase(), separator: ' to ' })).toBe('A to B');
		expect(dateRangeChipValue({ from: 'A', to: null })).toBe('from A');
		expect(dateRangeChipValue({ from: null, to: 'B' })).toBe('until B');
		expect(dateRangeChipValue({ from: undefined, to: undefined })).toBe('');
	});

	it('keeps popovers within the viewport and preserves reduced-motion transitions', () => {
		const anchor = { left: 280, top: 400, bottom: 420, width: 40, height: 20 };
		expect(pickSide(anchor, 500)).toBe('top');
		expect(pickSide(anchor, 900)).toBe('bottom');
		expect(place(anchor, { width: 200, height: 300 }, { width: 320, height: 500 })).toEqual({
			top: 94, left: 112, side: 'top'
		});
		expect(place({ ...anchor, left: -5, top: 50, bottom: 70 }, { width: 400, height: 400 }, { width: 320, height: 300 }))
			.toEqual({ top: 8, left: 8, side: 'bottom' });
		const fallback = {} as HTMLElement;
		const modal = {} as HTMLElement;
		expect(getPopoverPortalParent(undefined, fallback)).toBe(fallback);
		expect(getPopoverPortalParent({ closest: () => modal } as unknown as HTMLElement, fallback)).toBe(modal);
		expect(datePopoverIntro('top').duration).toBe(180);
		expect(datePopoverIntro('top').css(0)).toContain('translateY(4px)');
		expect(datePopoverIntro('bottom', true).duration).toBe(0);
		expect(datePopoverOutro(true).duration).toBe(0);
		expect(datePopoverOutro().css(0)).toContain('pointer-events: none');
	});

	it('focuses the active calendar control and wraps Tab within visible enabled controls', () => {
		const button = (tabIndex: number, offsetParent: object | null, disabled = false) => ({
			tabIndex, offsetParent, matches: () => disabled, getAttribute: () => String(tabIndex), focus: vi.fn()
		});
		const hidden = button(0, null);
		const disabled = button(0, {}, true);
		const first = button(1, {});
		const last = button(0, {});
		const ownerDocument = { activeElement: last };
		const controls = [hidden, disabled, first, last];
		const root = {
			ownerDocument, querySelectorAll: () => controls, contains: (item: unknown) => controls.includes(item as typeof first)
		} as unknown as HTMLElement;
		focusDatePopover(root);
		expect(last.focus).toHaveBeenCalledOnce();
		const preventDefault = vi.fn();
		const event = { key: 'Tab', shiftKey: false, preventDefault };
		containDatePopoverTab(event as unknown as KeyboardEvent, root);
		expect(preventDefault).toHaveBeenCalledOnce();
		expect(first.focus).toHaveBeenCalledOnce();
		ownerDocument.activeElement = first;
		containDatePopoverTab({ ...event, shiftKey: true } as unknown as KeyboardEvent, root);
		expect(last.focus).toHaveBeenCalledTimes(2);
	});
});
