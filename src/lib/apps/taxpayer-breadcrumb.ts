import { createContext, onMount } from 'svelte';

type ReadTaxpayerTin = () => string | undefined;

const [getRegisterTaxpayerTin, setRegisterTaxpayerTin] =
	createContext<(readTin: ReadTaxpayerTin) => () => void>();

export { setRegisterTaxpayerTin };

export function useTaxpayerBreadcrumb(readTin: ReadTaxpayerTin) {
	const register = getRegisterTaxpayerTin();
	onMount(() => register(readTin));
}
