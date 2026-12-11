import { createContext, onMount } from 'svelte';

export type ReadTaxpayerBreadcrumb = () => { label: string; href?: string } | undefined;

const [getRegisterTaxpayerBreadcrumb, setRegisterTaxpayerBreadcrumb] =
	createContext<(readBreadcrumb: ReadTaxpayerBreadcrumb) => () => void>();

export { setRegisterTaxpayerBreadcrumb };

export function useTaxpayerBreadcrumb(readBreadcrumb: ReadTaxpayerBreadcrumb) {
	const register = getRegisterTaxpayerBreadcrumb();
	onMount(() => register(readBreadcrumb));
}
