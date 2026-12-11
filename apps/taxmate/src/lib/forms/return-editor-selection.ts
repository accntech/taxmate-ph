import * as Effect from 'effect/Effect';
import { runPromiseWithCause } from '#lib/effect/run-promise-with-cause.ts';
import { getBusinessTaxForm } from './business-tax';
import { getCorporateIncomeForm } from './corporate-income';
import Form0605Editor from './form-0605/form-0605-editor.svelte';
import Form0619Editor from './withholding/form-0619/form-0619-editor.svelte';
import Form1601EQ from './withholding/form-1601-eq/form-1601-eq.svelte';
import { getIndividualIncomeForm } from './individual-income';
import { getWithholdingDefinition } from './withholding/withholding-definitions';

function loadEditor<K extends string, F extends object, C>(kind: K, fields: F, module: Promise<{ default: C }>) {
	return runPromiseWithCause(Effect.map(Effect.tryPromise(() => module), ({ default: Component }) => ({
		kind, ...fields, Component
	})));
}

export function selectReturnEditor(code: string) {
	const businessTaxForm = getBusinessTaxForm(code);
	if (businessTaxForm) {
		return loadEditor('business-tax', { form: businessTaxForm }, import('./business-tax/editor/business-tax-editor.svelte'));
	}

	const corporateForm = getCorporateIncomeForm(code);
	if (corporateForm) {
		return loadEditor('corporate', { form: corporateForm }, import('./corporate-income/editor/corporate-editor.svelte'));
	}

	const incomeForm = getIndividualIncomeForm(code);
	if (incomeForm) {
		return loadEditor('income', { form: incomeForm }, import('./individual-income/editor/income-editor.svelte'));
	}

	switch (code) {
		case '1601EQ':
			return { kind: '1601EQ' as const, Component: Form1601EQ };
		case '0605':
			return { kind: '0605' as const, Component: Form0605Editor };
		case '0619E':
		case '0619F':
			return { kind: '0619' as const, code, Component: Form0619Editor };
	}

	const definition = getWithholdingDefinition(code);
	if (definition) {
		return loadEditor('withholding', { definition }, import('./withholding/withholding-editor.svelte'));
	}

	return null;
}
