import { getContext, onMount, setContext } from 'svelte';

export type MobileBack = {
	href: string;
	label?: string;
	disabled?: boolean;
	replaceState?: boolean;
	onBack?: () => void;
};

export type ReadMobileBack = () => MobileBack | undefined;
type RegisterMobileBack = (read: ReadMobileBack) => () => void;

const key = Symbol('mobile back');

export function setRegisterMobileBack(register: RegisterMobileBack) {
	setContext(key, register);
}

export function useMobileBack(read: ReadMobileBack) {
	const register = getContext<RegisterMobileBack | undefined>(key);
	onMount(() => register?.(read));
}
