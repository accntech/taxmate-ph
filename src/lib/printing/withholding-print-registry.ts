import type { Component } from 'svelte';
import sharedStyles from '../forms/shared/withholding-print.css?raw';
import monthlyRemittanceStyles from '../forms/withholding/form-0619/form-0619-layout.css?raw';

export type WithholdingPrintComponent = Component<{ values: Record<string, string> }>;
type PrintForm = {
 component: () => Promise<{ default: WithholdingPrintComponent }>;
 style: () => Promise<{ default: string }>;
 layout?: string;
};

/** Each selectable version owns a compiled Svelte component and an explicit CSS override. */
const printForms: Record<string, PrintForm> = {
 '1601EQ': {
  component: () => import('../forms/withholding/form-1601-eq/form-1601-eq-print.svelte'),
  style: () => import('../forms/withholding/form-1601-eq/form-1601-eq-print.css?raw'),
 },
 '0605': {
  component: () => import('../forms/form-0605/form-0605-print.svelte'),
  style: () => import('../forms/form-0605/form-0605-print.css?raw'),
 },
 '0619E': {
  component: () => import('../forms/withholding/form-0619/form-0619e-print.svelte'),
  style: () => import('../forms/withholding/form-0619/form-0619e-print.css?raw'),
  layout: monthlyRemittanceStyles,
 },
 '0619F': {
  component: () => import('../forms/withholding/form-0619/form-0619f-print.svelte'),
  style: () => import('../forms/withholding/form-0619/form-0619f-print.css?raw'),
  layout: monthlyRemittanceStyles,
 },
 '1600': {
  component: () => import('../forms/withholding/printing/form-1600-print.svelte'),
  style: () => import('../forms/withholding/printing/form-1600-print.css?raw'),
 },
 '1600PTv2018': {
  component: () => import('../forms/withholding/printing/form-1600ptv2018-print.svelte'),
  style: () => import('../forms/withholding/printing/form-1600ptv2018-print.css?raw'),
 },
 '1600VTv2018': {
  component: () => import('../forms/withholding/printing/form-1600vtv2018-print.svelte'),
  style: () => import('../forms/withholding/printing/form-1600vtv2018-print.css?raw'),
 },
 '1600WP': {
  component: () => import('../forms/withholding/printing/form-1600wp-print.svelte'),
  style: () => import('../forms/withholding/printing/form-1600wp-print.css?raw'),
 },
 '1601C': {
  component: () => import('../forms/withholding/printing/form-1601c-print.svelte'),
  style: () => import('../forms/withholding/printing/form-1601c-print.css?raw'),
 },
 '1601Cv2018': {
  component: () => import('../forms/withholding/printing/form-1601cv2018-print.svelte'),
  style: () => import('../forms/withholding/printing/form-1601cv2018-print.css?raw'),
 },
 '1601E': {
  component: () => import('../forms/withholding/printing/form-1601e-print.svelte'),
  style: () => import('../forms/withholding/printing/form-1601e-print.css?raw'),
 },
 '1601F': {
  component: () => import('../forms/withholding/printing/form-1601f-print.svelte'),
  style: () => import('../forms/withholding/printing/form-1601f-print.css?raw'),
 },
 '1601FQ': {
  component: () => import('../forms/withholding/printing/form-1601fq-print.svelte'),
  style: () => import('../forms/withholding/printing/form-1601fq-print.css?raw'),
 },
 '1602': {
  component: () => import('../forms/withholding/printing/form-1602-print.svelte'),
  style: () => import('../forms/withholding/printing/form-1602-print.css?raw'),
 },
 '1602Qv2018': {
  component: () => import('../forms/withholding/printing/form-1602qv2018-print.svelte'),
  style: () => import('../forms/withholding/printing/form-1602qv2018-print.css?raw'),
 },
 '1603': {
  component: () => import('../forms/withholding/printing/form-1603-print.svelte'),
  style: () => import('../forms/withholding/printing/form-1603-print.css?raw'),
 },
 '1603Qv2018': {
  component: () => import('../forms/withholding/printing/form-1603qv2018-print.svelte'),
  style: () => import('../forms/withholding/printing/form-1603qv2018-print.css?raw'),
 },
 '1604C': {
  component: () => import('../forms/withholding/printing/form-1604c-print.svelte'),
  style: () => import('../forms/withholding/printing/form-1604c-print.css?raw'),
 },
 '1604CF': {
  component: () => import('../forms/withholding/printing/form-1604cf-print.svelte'),
  style: () => import('../forms/withholding/printing/form-1604cf-print.css?raw'),
 },
 '1604E': {
  component: () => import('../forms/withholding/printing/form-1604e-print.svelte'),
  style: () => import('../forms/withholding/printing/form-1604e-print.css?raw'),
 },
 '1604Ev2018': {
  component: () => import('../forms/withholding/printing/form-1604ev2018-print.svelte'),
  style: () => import('../forms/withholding/printing/form-1604ev2018-print.css?raw'),
 },
 '1604F': {
  component: () => import('../forms/withholding/printing/form-1604f-print.svelte'),
  style: () => import('../forms/withholding/printing/form-1604f-print.css?raw'),
 },
 '1606': {
  component: () => import('../forms/withholding/printing/form-1606-print.svelte'),
  style: () => import('../forms/withholding/printing/form-1606-print.css?raw'),
 },
 '1621': {
  component: () => import('../forms/withholding/printing/form-1621-print.svelte'),
  style: () => import('../forms/withholding/printing/form-1621-print.css?raw'),
 },
};

export async function getWithholdingPrintComponent(code: string): Promise<WithholdingPrintComponent> {
 const form = printForms[code];
 if (!form) throw new Error(`No print component is available for ${code}.`);
 return (await form.component()).default;
}

export async function getWithholdingPrintStyles(code: string): Promise<string> {
 const form = printForms[code];
 if (!form) throw new Error(`No print stylesheet is available for ${code}.`);
 return `${sharedStyles}\n${(await form.style()).default}\n${form.layout ?? ''}`;
}
