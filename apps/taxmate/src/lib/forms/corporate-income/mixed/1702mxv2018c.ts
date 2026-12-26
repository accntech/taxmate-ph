import { editableCorporateField, reviseCorporateFields } from '../source-data';
import january2018 from './1702mxv2018';

export default {
	...january2018,
	source: 'BIR-Form1702MXv2018C.hta',
	sha256: '0d3e55215fbaad68601c88747d2ab34fc57c161871a0fba719a9eb4ae95c579e',
	pages: reviseCorporateFields(january2018.pages, 'frm1702MX:', {
		txtPg1Pt1I6TINC4: field => ({ ...field, maxLength: 3 }),
		txtPg2Sc2It15B: editableCorporateField,
		txtPg2Sc2It15C: editableCorporateField,
		txtPg3Sc4Itm1A: editableCorporateField,
		txtPg3Sc4Itm1B: editableCorporateField,
		txtPg2Sc4Itm2A: editableCorporateField,
		txtPg2Sc4Itm2B: editableCorporateField,
		txtPg2Sc4Itm2C: editableCorporateField
	})
};
