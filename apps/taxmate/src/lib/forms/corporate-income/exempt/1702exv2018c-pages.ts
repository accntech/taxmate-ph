import { reviseCorporateFields } from '../source-data';
import january2018 from './1702exv2018-pages';

export default reviseCorporateFields(january2018, 'frm1702EX:', {
	txtPg2Pt4I40TaxRate: ({ maxLength, ...field }) => ({ ...field, defaultValue: '0', maxLength }),
	txtPg3TinC4: field => ({ ...field, maxLength: 5 })
});
