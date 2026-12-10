import * as Either from 'effect/Either';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { load } from 'cheerio';

export const businessTax = 'src/lib/forms/business-tax';
export const unsafeCss = /url\s*\(|expression\s*\(|behavior\s*:|@import|[\\<>]/i;

export function parseHtml(html: string) {
	// Use libxml2's HTML recovery to retain controls in malformed source tables.
	// Normalize malformed source syntax handled differently by older libxml2 releases.
	const normalized = html.replaceAll('</>', '').replace(/&nbsp(?![\w;])/g, '&nbsp;');
	const result = spawnSync('xmllint', ['--html', '--xmlout', '--recover', '--nonet', '--encode', 'UTF-8', '-'], {
		input: normalized, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024
	});
	if (result.error) throw new Error('Could not run xmllint. Install the libxml2 CLI tools and ensure xmllint is on PATH.', { cause: result.error });
	if (!result.stdout) throw new Error('xmllint could not recover the source HTML', { cause: result.stderr });
	return load(result.stdout, { xml: true }, false);
}

export function openPackage(script: string) {
	const [extracted, executable, output = fileURLToPath(new URL('..', import.meta.url))] = process.argv.slice(2);
	if (!extracted || !executable) {
		throw new Error(`Usage: bun ${script} EXTRACTED_DIRECTORY BIRForms.exe [OUTPUT_ROOT]`);
	}
	const decoded = readFileSync(executable);
	for (let offset = 0; offset < decoded.length; offset++) decoded[offset] ^= 0xff;
	const source = resolve(extracted);
	const root = resolve(output);

	function readVerified(file: string) {
		const raw = readFileSync(file);
		if (!raw.length || !decoded.includes(raw)) {
			throw new Error(`${file} differs from the 7.9.6.2 package.`);
		}
		return raw;
	}

	function form(code: string) {
		const resource = `BIR-Form${code}.hta`;
		const raw = readVerified(resolve(source, 'forms', resource));
		return new TextDecoder('utf-8', { fatal: true }).decode(raw);
	}

	function parseForm(code: string) {
		return Either.try(() => {
			const html = form(code);
			return { html, $: parseHtml(html) };
		});
	}
	return { source, root, readVerified, form, parseForm };
}
