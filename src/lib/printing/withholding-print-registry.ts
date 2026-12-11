import type { Component } from 'svelte';
import * as Effect from 'effect/Effect';
import { runPromiseWithCause } from '#lib/effect/run-promise-with-cause.ts';
import sharedStyles from '../forms/shared/withholding-print.css?raw';
import monthlyRemittanceStyles from '../forms/withholding/form-0619/form-0619-layout.css?raw';

export type WithholdingPrintComponent = Component<{ values: Record<string, string> }>;

// Each registered form owns one paired component and stylesheet.
const files: Record<string, string> = {
	'1601EQ': '../forms/withholding/form-1601-eq/form-1601-eq-print',
	'0605': '../forms/form-0605/form-0605-print',
	'0619E': '../forms/withholding/form-0619/form-0619e-print',
	'0619F': '../forms/withholding/form-0619/form-0619f-print',
	'1600': '../forms/withholding/printing/form-1600-print',
	'1600PTv2018': '../forms/withholding/printing/form-1600ptv2018-print',
	'1600VTv2018': '../forms/withholding/printing/form-1600vtv2018-print',
	'1600WP': '../forms/withholding/printing/form-1600wp-print',
	'1601C': '../forms/withholding/printing/form-1601c-print',
	'1601Cv2018': '../forms/withholding/printing/form-1601cv2018-print',
	'1601E': '../forms/withholding/printing/form-1601e-print',
	'1601F': '../forms/withholding/printing/form-1601f-print',
	'1601FQ': '../forms/withholding/printing/form-1601fq-print',
	'1602': '../forms/withholding/printing/form-1602-print',
	'1602Qv2018': '../forms/withholding/printing/form-1602qv2018-print',
	'1603': '../forms/withholding/printing/form-1603-print',
	'1603Qv2018': '../forms/withholding/printing/form-1603qv2018-print',
	'1604C': '../forms/withholding/printing/form-1604c-print',
	'1604CF': '../forms/withholding/printing/form-1604cf-print',
	'1604E': '../forms/withholding/printing/form-1604e-print',
	'1604Ev2018': '../forms/withholding/printing/form-1604ev2018-print',
	'1604F': '../forms/withholding/printing/form-1604f-print',
	'1606': '../forms/withholding/printing/form-1606-print',
	'1621': '../forms/withholding/printing/form-1621-print',
};

const components = import.meta.glob<WithholdingPrintComponent>([
	'../forms/form-0605/*-print.svelte',
	'../forms/withholding/{form-0619,form-1601-eq,printing}/*-print.svelte'
], { import: 'default' });

const styles = import.meta.glob<string>([
	'../forms/form-0605/*-print.css',
	'../forms/withholding/{form-0619,form-1601-eq,printing}/*-print.css'
], { query: '?raw', import: 'default' });

function loadResource<T>(code: string, kind: 'component' | 'stylesheet', loads: Record<string, () => Promise<T>>) {
	const file = files[code] + (kind === 'component' ? '.svelte' : '.css');
	return Effect.tryPromise(() => {
		const load = loads[file];
		if (!load) throw new Error(`No print ${kind} is available for ${code}.`);
		return load();
	});
}

export function getWithholdingPrintComponent(code: string): Promise<WithholdingPrintComponent> {
	return runPromiseWithCause(loadResource(code, 'component', components));
}

export function getWithholdingPrintStyles(code: string): Promise<string> {
	const layout = code === '0619E' || code === '0619F' ? monthlyRemittanceStyles : '';
	return runPromiseWithCause(Effect.map(loadResource(code, 'stylesheet', styles), css => [sharedStyles, css, layout].join('\n')));
}
