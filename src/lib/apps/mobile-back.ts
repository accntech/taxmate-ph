import { getContext, onMount, setContext } from 'svelte';

export function isSameUrlStateUpdate({ type, shallow, from, to }: {
	type: string;
	shallow: boolean;
	from: { url: URL } | null;
	to: { url: URL } | null;
}) {
	return type === 'goto' && shallow && !!from && from.url.href === to?.url.href;
}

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
