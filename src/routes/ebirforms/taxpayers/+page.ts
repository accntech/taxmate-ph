import { ebirformsListData, loadEbirformsList } from '#lib/ebirforms/list-data.ts';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ depends }) => {
	depends(ebirformsListData);
	return { list: await loadEbirformsList() };
};
