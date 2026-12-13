import { beforeEach, expect, it, vi } from 'vitest';
import { selectReturnEditor } from '#lib/forms/return-editor-selection.ts';
import { getLegacyInterestATCOptions } from '#lib/forms/shared/editor/atc-picker.ts';
import { reportedSawtWithholding } from '#lib/forms/sawt-withholding.ts';
import { activateReturnLink, getReturnPage, returnPageUrl, selectReturnPage, returnHrefWithoutPage } from '#lib/forms/shared/editor/return-page-navigation.ts';

const nav = vi.hoisted(() => ({ goto: vi.fn(), page: { state: {}, url: new URL('https://taxmate.test/form?draft=1&page=3#amount') } }));
vi.mock('$app/navigation', () => ({ goto:nav.goto }));
vi.mock('$app/state', () => ({ page:nav.page }));
vi.mock('$app/env', () => ({ browser:true, building:false, dev:false, version:'test' }));
vi.mock('#lib/forms/business-tax/editor/business-tax-editor.svelte', () => ({ default: vi.fn() }));
vi.mock('#lib/forms/corporate-income/editor/corporate-editor.svelte', () => ({ default: vi.fn() }));
vi.mock('#lib/forms/individual-income/editor/income-editor.svelte', () => ({ default: vi.fn() }));
vi.mock('#lib/forms/withholding/withholding-editor.svelte', () => ({ default: vi.fn() }));
vi.mock('#lib/forms/form-0605/form-0605-editor.svelte', () => ({ default: vi.fn() }));
vi.mock('#lib/forms/withholding/form-0619/form-0619-editor.svelte', () => ({ default: vi.fn() }));
vi.mock('#lib/forms/withholding/form-1601-eq/form-1601-eq.svelte', () => ({ default: vi.fn() }));
beforeEach(() => { nav.goto.mockReset(); });

it.each([
	['0605','0605',false], ['0619E','0619',false], ['0619F','0619',false], ['1601EQ','1601EQ',false],
	['2550M','business-tax',true], ['1702EX','corporate',true], ['1701','income',true], ['1600','withholding',true]
] as const)('selects the %s editor and preserves how callers obtain it', async (code,kind,lazy) => {
	const selected = selectReturnEditor(code);
	expect(selected instanceof Promise).toBe(lazy);
	const editor = await selected;
	expect(editor?.kind).toBe(kind);
	expect(typeof editor?.Component).toBe('function');
});
it('returns a synchronous empty selection for unregistered forms', () => expect(selectReturnEditor('not-a-form')).toBeNull());
it('limits legacy interest choices for government withholding', () => {
	const all = getLegacyInterestATCOptions('P');
	expect(all.length).toBeGreaterThan(4);
	expect(getLegacyInterestATCOptions('G')).toEqual([...all.filter(o=>['WI440','WI441','WI442'].includes(o.value)), { value:'NA',label:'Not Applicable' }]);
});
it('uses the June 1701 activity suffix for reported withholding', () => {
	const key='frm1701:txtPg5mScJI4CreditableTaxFourthQuarterC2SP3';
	expect(reportedSawtWithholding('1701',{[key]:'1,200.50'},'2024-12-31')).toBe(true);
	expect(reportedSawtWithholding('1701',{[key]:'0.00','other':'200'},'2024-12-31')).toBe(false);
});
it('updates page selection without losing a draft query, hash, focus or scroll', async () => {
	expect(getReturnPage()).toBe('3');
	expect(returnPageUrl('1').href).toBe('https://taxmate.test/form?draft=1#amount');
	await selectReturnPage('3');
	expect(nav.goto).not.toHaveBeenCalled();
	await selectReturnPage('4');
	expect(nav.goto).toHaveBeenCalledExactlyOnceWith(new URL('https://taxmate.test/form?draft=1&page=4#amount'), { reset: false, persistState: true, state: { taxpayerListProfile: undefined, returnListHistory: { href: undefined, steps: 1 } } });
	expect(returnHrefWithoutPage(nav.page.url.href)).toBe('https://taxmate.test/form?draft=1#amount');
});
it('intercepts ordinary primary clicks and leaves modified clicks to the browser', () => {
	const navigate=vi.fn();
	for (const props of [{button:1},{metaKey:true},{ctrlKey:true},{shiftKey:true},{altKey:true},{}]) {
		const event = {button:0,...props,preventDefault:vi.fn()};
		activateReturnLink(event as unknown as MouseEvent,navigate);
		expect(event.preventDefault).toHaveBeenCalledTimes(Object.keys(props).length ? 0 : 1);
	}
	expect(navigate).toHaveBeenCalledOnce();
});
