import * as Option from 'effect/Option';

export type BirDispatcherConfig = {
	primaryAddress: string;
	backupAddress: string;
	clientVersion: string;
};

export const defaultBirDispatcherConfig: Readonly<BirDispatcherConfig> = {
	primaryAddress: 'http://birgovph.com/',
	backupAddress: 'http://ws1.birgovph.com/',
	clientVersion: '7.9.6.0'
};

const parseUrl = Option.liftThrowable((value: string) => new URL(value));

export function isDispatcherAddress(value: unknown): value is string {
	if (typeof value !== 'string' || !/^https?:\/\/[^/\\]/i.test(value) || /[?#]/.test(value)) return false;
	const url = parseUrl(value);
	return Option.isSome(url) && !url.value.username && !url.value.password;
}

export function isBirClientVersion(value: unknown): value is string {
	return typeof value === 'string' && /^[0-9]+(?:\.[0-9]+)*$/.test(value);
}
