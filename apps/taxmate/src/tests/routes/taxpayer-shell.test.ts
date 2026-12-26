import { render } from 'svelte/server';
import { createRawSnippet } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
const { page } = vi.hoisted(() => ({
 page: {
  url: new URL('http://localhost/ebirforms/taxpayers'),
  route: { id: null },
  state: {} as App.PageState,
  get params() {
   const parts = this.url.pathname.split('/');
   return { id: parts[3], formCode: parts[5] };
  }
 }
}));
vi.mock('$app/state', () => ({ page }));
import Layout from '../../routes/+layout.svelte';
const children = createRawSnippet(() => ({ render: () => '<div>Page content</div>' }));

describe('contextual preparation guidance', () => {
 it('keeps the taxpayer directory focused on selecting a taxpayer', () => {
  page.url = new URL('http://localhost/ebirforms/taxpayers');
  const { body } = render(Layout, { props: { children } });
  expect(body).not.toContain('aria-label="Tax Returns preparation steps"');
  expect(body).toContain('Workspaces');
  expect(body).toContain('Settings');
 });
 it('omits the sidebar preparation guide when working on a return', () => {
  page.url = new URL('http://localhost/ebirforms/taxpayers/1234567890000/forms/1601EQ');
  const { body } = render(Layout, { props: { children } });
  expect(body).not.toContain('aria-label="Tax Returns preparation steps"');
 });
});

describe('topbar breadcrumbs', () => {
 function breadcrumbs(path: string, state: App.PageState = {}) {
  page.state = state;
  page.url = new URL(`http://localhost${path}`);
  const { body } = render(Layout, { props: { children } });
  return body.match(/<nav[^>]*aria-label="Breadcrumb"[^>]*>([\s\S]*?)<\/nav>/)?.[1] ?? '';
 }
 it('links a direct visit to the directory without adding a taxpayer details step', () => {
  const nav = breadcrumbs('/ebirforms/taxpayers/1234567890000/forms');
  expect(nav).toContain('href="/ebirforms/taxpayers"');
  expect(nav).toContain('Tax Returns');
  expect(nav).not.toContain('href="/ebirforms/taxpayers/1234567890000"');
  expect(nav).toContain('aria-current="page"');
 });
 it('links back to the taxpayer when opened from the same profile', () => {
  const profile = '/ebirforms/taxpayers/1234567890000';
  const nav = breadcrumbs(profile + '/forms', { taxpayerListProfile: profile });
  expect(nav).toContain('href="/ebirforms/taxpayers"');
  expect(nav).toContain('href="/ebirforms/taxpayers/1234567890000"');
  expect(nav).toContain('aria-current="page"');
  expect(nav).toContain('Tax Returns');
  expect(nav).not.toContain('TaxMate');
  expect(nav).not.toContain('href="/ebirforms/taxpayers/1234567890000/forms"');
 });
 it('links a return editor back to Tax Returns', () => {
  const nav = breadcrumbs('/ebirforms/taxpayers/1234567890000/forms/1601EQ');
  expect(nav).toContain('href="/ebirforms/taxpayers/1234567890000/forms"');
  expect(nav).toContain('BIR Form 1601EQ');
 });
 it.each([
  ['/ebirforms/taxpayers', 'Tax Returns'],
  ['/ebirforms/taxpayers/new', 'New taxpayer'],
  ['/ebirforms/taxpayers/1234567890000/edit', 'Edit taxpayer'],
  ['/settings', 'Settings'],
  ['/', 'Suite']
 ])('identifies the current page at %s', (path, label) => {
  const nav = breadcrumbs(path);
  expect(nav).toContain(label);
  expect(nav).toContain('aria-current="page"');
  expect(nav).not.toContain('TaxMate');
 });
});
