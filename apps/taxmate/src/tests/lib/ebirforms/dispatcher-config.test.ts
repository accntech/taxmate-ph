import { expect, it } from 'vitest';
import { defaultBirDispatcherConfig, isBirClientVersion, isDispatcherAddress } from '#lib/ebirforms/bir-dispatcher-config.ts';

it('accepts the bundled addresses, simple HTTP bases and numeric version segments', () => {
	for (const address of [defaultBirDispatcherConfig.primaryAddress, defaultBirDispatcherConfig.backupAddress, 'HTTPS://localhost:8080/dispatch/']) {
		expect(isDispatcherAddress(address)).toBe(true);
	}
	for (const version of [defaultBirDispatcherConfig.clientVersion, '0', '01.2.003']) expect(isBirClientVersion(version)).toBe(true);
});

it('rejects malformed endpoints and nonnumeric or empty version segments', () => {
	for (const address of [undefined, 123, '', 'ftp://test.com', 'http:///abc', 'https://[', 'http://user@localhost', 'https://localhost/#a', 'http://localhost/?q=1']) {
		expect(isDispatcherAddress(address)).toBe(false);
	}
	for (const version of [undefined, 2, '', 'v1.2', '1..2', '1.', ' 1']) expect(isBirClientVersion(version)).toBe(false);
});
