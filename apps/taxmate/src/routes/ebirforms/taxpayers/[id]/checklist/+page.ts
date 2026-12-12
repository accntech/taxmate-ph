import { ebirformsListData, loadEbirformsList } from '#lib/ebirforms/list-data.ts';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ depends, params }) => {
	depends(ebirformsListData);
	return { taxpayerId: params.id, list: await loadEbirformsList() };
};
