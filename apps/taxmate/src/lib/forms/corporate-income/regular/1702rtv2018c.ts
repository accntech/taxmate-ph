import { editableCorporateField, reviseCorporateFields } from '../source-data';
import january2018 from './1702rtv2018';

export default reviseCorporateFields(january2018, 'frm1702RT:', {
	drpPg1I5AtcOther: field => ({
		...field,
		options: [
			...field.options!,
			{ value: 'IC101_25%', label: 'IC101 - REGIONAL OPERATING HEADQUARTERS - 25%' },
			{ value: 'IC190_25%', label: 'IC190 - OFFSHORE BANKING UNITS (OBUs) - 25%' },
			{ value: 'IC191_25%', label: 'IC191 - FOREIGN CURRENCY DEPOSIT UNITS (FCDU’s) - 25%' }
		]
	}),
	txtPg2TIN4: field => ({ ...field, maxLength: 5 }),
	Pg2Pt4I40IncomeTaxRate: (field, row) => {
		row.label = 'Applicable Income Tax Rate %';
		return { ...field, label: '40 Applicable Income Tax Rate %', defaultValue: '30' };
	},
	txtPg2Pt4I42MinimumCorporate: editableCorporateField,
	txtPg2Pt5I57SpecialAllowable: editableCorporateField,
	txtPg3TIN4: field => ({ ...field, maxLength: 5 }),
	txtPg4TIN4: field => ({ ...field, maxLength: 5 })
});
