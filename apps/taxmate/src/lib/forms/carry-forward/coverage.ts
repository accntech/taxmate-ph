import { annualExpandedWithholding, monthlyFiledPrincipal } from './expanded-withholding';
import { compensationProjectionFields } from './annual-compensation-remittances';
import { getCorporateIncomeForm } from '../corporate-income';
import { annualIndividualWithholding } from './annual-individual';
import { expandedWithholdingCarryForward, revisedVatCarryForward } from './periodic-balances';
import { legacyQuarterlyIndividualCarryForward, quarterlyIndividualCarryForward } from './quarterly-individual';
import { revisedQuarterlyCorporateCarryForward } from './quarterly-corporate';
import { annualFilingFields, isShortFilingPeriod } from '../individual-income';
import type { AmendmentRule, AmountRule, CarryForwardRule, ReturnValues } from './rule-types';

export type { AmendmentRule, AmountSource, CarryForwardAmount, CarryForwardRule, ReturnValues } from './rule-types';

const amounts: Record<string, AmountRule> = {
 '1701v2018': annualIndividualWithholding('1701v2018'),
 '1701A': annualIndividualWithholding('1701A'),
 '1701MS': annualIndividualWithholding('1701MS'),
 '1701Q': legacyQuarterlyIndividualCarryForward,
 '1701Qv2018': quarterlyIndividualCarryForward,
 '1702Qv2018C': revisedQuarterlyCorporateCarryForward,
 '1601EQ': expandedWithholdingCarryForward,
 '1604Ev2018': annualExpandedWithholding,
 '2550Qv2024': revisedVatCarryForward
};

// These revisions have one filing per exact period, subject to the additional identity fields below.
const periodicControls: Record<string, string> = {
 '1601EQ': 'frm1601EQ:optAmendedReturn',
 '0619E': 'frm0619E:optAmend',
 '0619F': 'frm0619F:optAmend',
 '1600': 'frm1600:optAmend',
 '1601E': 'frm1601E:optAmend',
 '1601F': 'frm1601F:optAmend',
 '1601FQ': 'frm1601FQ:optAmend',
 '1600PTv2018': 'frm1600PT:optAmend',
 '1600VTv2018': 'frm1600VT:optAmend',
 '1601C': 'frm1601c:optAmend',
 '1601Cv2018': 'frm1601c:optAmend',
 '1603': 'frm1603:optAmend',
 '1603Qv2018': 'frm1603Q:optAmend',
 '1602': 'frm1602:optAmend',
 '1602Qv2018': 'frm1602Q:optAmend',
 '1604C': 'frm1604c:optAmend',
 '1604CF': 'frm1604cf:optAmend',
 '1604E': 'frm1604e:optAmend',
 '1604Ev2018': 'frm1604e:optAmend',
 '1604F': 'frm1604f:optAmend',
 '1700': 'frm1700:AmendedRtn',
 '1700v2018': 'frm1700:rdoPg1I2Amended',
 '1701': 'frm1701:rdoPg1I2Ammend',
 '1701v2018': 'frm1701:rdoPg1I2Amended',
 '1701A': 'frm1701A:optAmendedReturn',
 '1701MS': 'frm1701MS:txtAmended',
 '1701Q': 'frm1701q:AmendedRtn',
 '1701Qv2018': 'frm1701q:AmendedRtn',
 '1702EX': 'frm1702EX:rdoPg1I3Amended',
 '1702EXv2018': 'frm1702EX:rdoPg1I3Amended',
 '1702EXv2018C': 'frm1702EX:rdoPg1I3Amended',
 '1702MX': 'frm1702MX:rdoPg1I3Amended',
 '1702MXv2018': 'frm1702MX:rdoPg1I3Amended',
 '1702MXv2018C': 'frm1702MX:rdoPg1I3Amended',
 '1702Q': 'frm1702q:optRemenderRtn',
 '1702Qv2008C': 'frm1702q:optRemenderRtn',
 '1702Qv2018C': 'frm1702q:rbAmendedRtn',
 '1702RT': 'frm1702RT:rdoPg1I2Ammend',
 '1702RTv2018': 'frm1702RT:rdoPg1I3Ammend',
 '1702RTv2018C': 'frm1702RT:rdoPg1I3Ammend',
 '2550M': 'frm2550m:OptAmendedYN',
 '2550Q': 'frm2550q:AmendedRtn',
 '2550Qv2024': 'frm2550qv2024:AmendedRtn',
 '2551': 'frm2551:amendedRtn',
 '2551Qv2018': 'frm2551Qv2018:amendedRtn',
 '2551M': 'frm2551m:ctypeCode',
 '2553': 'frm2553:optAmended',
 '1704': 'frm1704:amended',
 '1707A': 'frm1707A:amended',
 '1707Av2021': 'frm1707Av2021:amended',
 '2000v2018': 'frm2000:AmendedRtn'
};

const manualCodes = {
 payments: ['0605'],
 transactionIdentity: ['1600WP', '1606', '1621', '2552', '2552v2018', '1706', '1707', '1707v2018',
  '1707v2021', '1800', '1800v2018', '1801', '1801v2018', '2000', '2000OT', '2000OTv2018'],
 exciseIdentity: ['2200A', '2200Av2020', '2200AN', '2200ANv2018', '2200Cv2018', '2200M', '2200Mv2018',
  '2200P', '2200Pv2020', '2200S', '2200T', '2200Tv2020']
} as const;

const fiscalMonth = 'filing:yearEndMonth';
const accountingType = 'filing:accountingPeriod';
const amendedYesWords = new Set(['1700v2018', '1701', '1701v2018']);
const corporateFullPeriod = 'filing:fullPeriod';

function amendmentRule(code: string, field: string): AmendmentRule {
 const corporate = getCorporateIncomeForm(code);
 const identityFields = code === '0619F' ? ['frm0619F:txtTaxTypeCode']
  : corporate?.periodType && corporate.month ? [accountingType, fiscalMonth, ...(corporate.shortPeriod ? [corporateFullPeriod] : [])]
  : annualFilingFields[code] ? [fiscalMonth]
  : undefined;
 const word = amendedYesWords.has(code);
 return { field, yes: word ? 'Yes' : 'Y', no: word ? 'No' : 'N', sourceCodes: [code], identityFields };
}

const noAmounts: AmountRule = { sourceCodes: [], projectionFields: [] };

function manualGroup(codes: readonly string[], manualReason: string): [string, CarryForwardRule][] {
 return codes.map(code => [code, { ...noAmounts, manualReason }]);
}

export const carryForwardCoverage: Readonly<Record<string, CarryForwardRule>> = Object.freeze(Object.fromEntries([
 ...Object.entries(periodicControls).map(([code, field]): [string, CarryForwardRule] => [
  code,
  {
   ...(amounts[code] ?? noAmounts),
   ...(code === '0619E' ? { projectionFields: [monthlyFiledPrincipal] } : {}),
   ...(code === '1601C' || code === '1601Cv2018' ? { projectionFields: compensationProjectionFields(code) } : {}),
   amendment: amendmentRule(code, field),
   ...(amounts[code] ? {} : { manualReason: code === '1604E' ? 'This revision requires monthly remittances. Filed quarterly 1601EQ totals do not identify each month.' : 'Amount proposals require a verified revision-specific mapping and attributable filing or payment evidence.' })
  }
 ]),
 ...manualGroup(manualCodes.payments, 'Payment form 0605 can cover multiple purposes during a period. Automatic matching requires a verified payment identity and evidence.'),
 ...manualGroup(manualCodes.transactionIdentity, 'Multiple distinct returns can share a period or transaction date. Use manual entry until the applicable transaction identity is verified.'),
 ...manualGroup(manualCodes.exciseIdentity, 'Excise filings require verified facility, product, and sequence information to identify the filing and any available balance.')
]));

export function getCarryForwardRule(code: string): CarryForwardRule | undefined {
 return Object.hasOwn(carryForwardCoverage, code) ? carryForwardCoverage[code] : undefined;
}

export function projectCarryForwardValues(code: string, values: ReturnValues): ReturnValues {
 return Object.fromEntries((getCarryForwardRule(code)?.projectionFields ?? [])
  .filter(field => Object.hasOwn(values, field) && typeof values[field] === 'string')
  .map(field => [field, values[field]]));
}

export function projectFilingIdentity(code: string, values: ReturnValues): ReturnValues {
 const corporate = getCorporateIncomeForm(code);
 const fields = getCarryForwardRule(code)?.amendment?.identityFields ?? [];
 const projected: ReturnValues = {};
 for (const field of fields) {
  if (field === accountingType && corporate?.periodType) {
   const choice = values[corporate.periodType]?.trim().toUpperCase();
   if (choice === 'C' || choice === 'F') projected[field] = choice;
  } else if (field === fiscalMonth && corporate?.month) {
   const month = projected[accountingType] === 'C' ? 12 : Number(values[corporate.month]);
   if (Number.isInteger(month) && month >= 1 && month <= 12) projected[field] = String(month).padStart(2, '0');
  } else if (field === corporateFullPeriod && corporate?.shortPeriod) {
   if (values[corporate.shortPeriod] === 'N') projected[field] = 'Y';
  } else if (field === fiscalMonth && annualFilingFields[code]) {
   const annual = annualFilingFields[code]!;
   if (values[annual.shortPeriod] && !isShortFilingPeriod(annual, values)) projected[field] = '12';
  } else {
   const value = values[field]?.trim().toUpperCase();
   if (value) projected[field] = value;
  }
 }
 return projected;
}
