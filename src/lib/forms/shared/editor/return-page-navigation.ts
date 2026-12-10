import { browser } from '$app/environment';
import { goto } from '$app/navigation';
import { page } from '$app/state';
import type { Snippet } from 'svelte';

export function getReturnPage() {
	if (!browser) return '1';
	return page.url.searchParams.get('page') ?? '1';
}

export const returnReadOnlyContext = Symbol('return read-only');
export const returnCalculatedWithholdingContext = Symbol('return calculated withholding');
export const mobileReturnPaginationContext = Symbol('mobile return pagination');

export type RegisterMobileReturnPagination = (pagination: Snippet<[busy: boolean]>) => () => void;

export function returnPageUrl(id: string) {
	const url = new URL(page.url.href);
	if (id === '1') url.searchParams.delete('page');
	else url.searchParams.set('page', id);

	return url;
}

export function activateReturnLink(event: MouseEvent, navigate: () => void | Promise<void>) {
	if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
	event.preventDefault();
	void navigate();
}

export async function selectReturnPage(id: string) {
	const url = returnPageUrl(id);
	if (url.href !== page.url.href) {
		await goto(url, { noScroll: true, keepFocus: true });
	}
}

export function returnHrefWithoutPage(href: string) {
	const url = new URL(href);
	url.searchParams.delete('page');
	return url.href;
}
