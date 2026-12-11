import { render } from 'svelte/server';
import { afterEach, describe, expect, it } from 'vitest';
import TaxpayerList from '../../routes/ebirforms/taxpayers/+page.svelte';
import { ebirformsWorkspace as workspace, initialProfile } from '#lib/ebirforms/ebirforms-workspace.svelte.ts';

const loaded = { profileResult: { profiles: [initialProfile], error: null }, storageReady: true, storageError: '' };

afterEach(() => {
 workspace.profiles = [{ ...initialProfile }];
});

describe('taxpayer load recovery presentation', () => {
 it('does not present the sample when the saved directory is empty', () => {
  workspace.profiles = [];
  const list = { ...loaded, profileResult: { profiles: [], error: null } };
  const { body } = render(TaxpayerList, { props: { data: { list }, params: {} } });
  expect(body).not.toContain('Sample Taxpayer');
  expect(body).not.toContain('1 saved taxpayer');
 });
 it('shows plain-language failure and Retry without actionable stale rows', () => {
  const list = {
   ...loaded,
   profileResult: {
    profiles: null,
    error: { message: 'Taxpayer profiles could not be loaded. Try again.', details: 'private diagnostic' }
   }
  };
  const { body } = render(TaxpayerList, { props: { data: { list }, params: {} } });
  expect(body).toContain('Retry');
  expect(body).toContain('Taxpayer profiles could not be loaded. Try again.');
  expect(body).not.toContain(`href="/ebirforms/taxpayers/${initialProfile.id}/forms"`);
  expect(body).not.toContain('More actions for Sample Taxpayer');
 });
 it('emphasizes opening forms and groups administrative actions', () => {
  const { body } = render(TaxpayerList, { props: { data: { list: loaded }, params: {} } });
  const taxpayerLink = body.match(/<a\b[^>]*href="([^"]+)"[^>]*>\s*Sample Taxpayer\s*<\/a>/);
  expect(taxpayerLink?.[1]).toBe(`/ebirforms/taxpayers/${initialProfile.id}/forms`);
  expect(body).not.toContain('Edit profile for Sample Taxpayer');
  expect(body).toContain('More actions for Sample Taxpayer');
  expect(body).not.toContain('>Archive</button>');
  expect(body).not.toContain('>Delete</button>');
 });
});
