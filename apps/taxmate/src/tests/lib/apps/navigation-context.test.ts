import { expect, it, vi } from 'vitest';
import { setRegisterMobileBack, useMobileBack } from '#lib/apps/mobile-back.ts';
import { setRegisterTaxpayerBreadcrumb, useTaxpayerBreadcrumb } from '#lib/apps/taxpayer-breadcrumb.ts';

const lifecycle = vi.hoisted(() => ({
	context: new Map<symbol, unknown>(), mount: vi.fn()
}));
vi.mock('svelte', () => {
	const read = (key: symbol) => lifecycle.context.get(key);
	const write = (key: symbol, value: unknown) => lifecycle.context.set(key,value);
	return { getContext:read, setContext:write, onMount:lifecycle.mount, createContext:() => {
		const key = Symbol();
		return [() => read(key), (value: unknown) => write(key,value)];
	} };
});

it('registers mobile back at mount and returns the host cleanup', () => {
	const read = () => ({href:'/taxpayers',label:'Taxpayers'});
	useMobileBack(read);
	expect(lifecycle.mount.mock.lastCall?.[0]()).toBeUndefined();
	const dispose = vi.fn();
	const register = vi.fn(() => dispose);
	setRegisterMobileBack(register);
	useMobileBack(read);
	expect(register).not.toHaveBeenCalled();
	expect(lifecycle.mount.mock.lastCall?.[0]()).toBe(dispose);
	expect(register).toHaveBeenCalledExactlyOnceWith(read);
	expect(read()).toEqual({href:'/taxpayers',label:'Taxpayers'});
});

it('registers the live taxpayer breadcrumb reader with its owning layout', () => {
	const read = () => ({label:'Profile',href:'/taxpayers/123'});
	const dispose = vi.fn();
	const register = vi.fn(() => dispose);
	setRegisterTaxpayerBreadcrumb(register);
	useTaxpayerBreadcrumb(read);
	expect(register).not.toHaveBeenCalled();
	expect(lifecycle.mount.mock.lastCall?.[0]()).toBe(dispose);
	expect(register).toHaveBeenCalledExactlyOnceWith(read);
	expect(read()).toEqual({label:'Profile',href:'/taxpayers/123'});
});
