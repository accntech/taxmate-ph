import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { DateInput } from '#lib/components/ui/date-input/index.ts';

describe('project date input', () => {
	it('uses the segmented date control and preserves ISO calendar dates', () => {
		const html = render(DateInput, { props: { id: 'date-paid', label: 'Date paid', value: '2024-02-29', required: true } }).body;
		expect((html.match(/role="spinbutton"/g) ?? []).length).toBe(3);
		expect(html.includes('type="date"')).toBe(false);
		expect(html).toContain('aria-label="Open calendar"');
		expect(html).not.toContain('aria-label="Clear date"');
		expect(html).toContain('id="date-paid"');
		expect(html).toContain('value="02"');
		expect(html).toContain('value="29"');
		expect(html).toContain('value="2024"');
	});
	it('offers clearing only for enabled, populated dates when opted in', () => {
		const props = { id: 'date-paid', clearable: true, value: '2024-02-29' };
		const html = render(DateInput, { props }).body;
		expect(html).toContain('aria-label="Clear date"');
		expect(html).toContain('aria-label="Open calendar"');
		expect(render(DateInput, { props: { ...props, value: '' } }).body).not.toContain('aria-label="Clear date"');
		expect(render(DateInput, { props: { ...props, disabled: true } }).body).not.toContain('aria-label="Clear date"');
	});
	it('associates validation with all date segments and labels the field group', () => {
		const html = render(DateInput, { props: { id: 'due', label: 'Due date', value: '', error: 'Enter a valid due date.' } }).body;
		expect(html).toContain('Enter a valid due date.');
		expect((html.match(/aria-invalid="true"/g) ?? []).length).toBe(3);
		expect(html).toMatch(/role="group"[^>]*aria-labelledby="[^"]+"[^>]*aria-describedby="[^"]+"/);
	});
});
