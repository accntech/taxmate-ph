import { redirect } from '@sveltejs/kit';
import { alphaFilingsHref } from '#lib/alphalist/routes.ts';
import type { PageLoad } from './$types';

export const load: PageLoad = ({ params }) => redirect(308, alphaFilingsHref(params.id));
