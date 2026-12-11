import { filedAmount } from './carry-forward/rule-types';

const corporateExempt = [
  'frm1702EX:txtPg2Pt4I44CreditableTaxWithheldFromPrevQrt',
  'frm1702EX:txtPg2Pt4I45CreditableTaxWithheldFor4thQrt'
];
const corporateMixed = ['24', '25'].flatMap(item => ['A', 'B', 'C', 'D']
  .map(column => `frm1702MX:txtPg2Sc3It${item}${column}`));
const corporateRegular = [
  'frm1702RT:txtPg2Pt4I48CreditableTaxWithheldFromPrevious',
  'frm1702RT:txtPg2Pt4I49CreditableTaxWithheldFor4thQuarter'
];
const legacyCorporateQuarter = ['frm1702q:txt31E'];

// Annual returns report withholding for the full year. Quarterly returns use
// this quarter's credit only. Exclude compensation withholding and tax payments.
const fieldsByForm: Record<string, readonly string[]> = {
  '1701': [
    'frm1701:txtPg9Sc9I3TaxPayerC1', 'frm1701:txtPg9Sc9I3SpouseC2',
    'frm1701:txtPg9Sc9I4TaxPayerC1', 'frm1701:txtPg9Sc9I4SpouseC2'
  ],
  '1701v2018': ['frm1701:txtPg4IPart7_3A', 'frm1701:txtPg4IPart7_3B', 'frm1701:txtPg4IPart7_4A', 'frm1701:txtPg4IPart7_4B'],
  '1701A': ['frm1701A:txt59A', 'frm1701A:txt59B', 'frm1701A:txt60A', 'frm1701A:txt60B'],
  '1701MS': [
    'frm1701MS:txtCreditableTaxNo3a', 'frm1701MS:txtCreditableTaxNo3b',
    'frm1701MS:txtCreditableFourthQuarterNo4a', 'frm1701MS:txtCreditableFourthQuarterNo4b'
  ],
  '1701Q': ['frm1701q:txt38G', 'frm1701q:txt38H'],
  '1701Qv2018': ['frm1701q:txt58A', 'frm1701q:txt58B'],
  '1702EXv2018': corporateExempt,
  '1702EXv2018C': corporateExempt,
  '1702MX': ['5', '6'].flatMap(item => ['A', 'B', 'C', 'D'].map(column => `frm1702MX:txtPg6Sc8I${item}C${column}`)),
  '1702MXv2018': corporateMixed,
  '1702MXv2018C': corporateMixed,
  '1702RT': ['frm1702RT:txtPg6Sc7I5CreditableTaxWithheldFromPrevious', 'frm1702RT:txtPg6Sc7I6CreditableTaxWithheldFor4thQuarter'],
  '1702RTv2018': corporateRegular,
  '1702RTv2018C': corporateRegular,
  '1702Q': legacyCorporateQuarter,
  '1702Qv2008C': legacyCorporateQuarter,
  '1702Qv2018C': ['frm1702q:Sched4:txtTax5'],
  '2550M': ['frm2550m:txtTax23A'],
  '2550Q': ['frm2550q:txtTax26B'],
  '2550Qv2024': ['frm2550qv2024:creditableVat'],
  '2551M': ['frm2551m:txt20A'],
  '2551': ['frm2551:txtTax20A'],
  '2551Qv2018': ['frm2551Qv2018:txt15'],
  '2553': ['frm2553:txt20B']
};

export function hasSawtWithholdingFields(formCode: string): boolean {
  return Object.hasOwn(fieldsByForm, formCode);
}

function positive(value: string | undefined): boolean {
  return Number(filedAmount(value?.replaceAll(',', ''))) > 0;
}

export function reportedSawtWithholding(
  formCode: string,
  values: Record<string, string>,
  periodEnd: string
): boolean | undefined {
  if (!hasSawtWithholdingFields(formCode)) return;
  if (fieldsByForm[formCode].some(field => positive(values[field]))) return true;
  if (formCode === '1701') {
    // June 2013 activity controls are filed under their specific activity suffix.
    return Object.entries(values).some(([field, value]) =>
      /^frm1701:txtPg5mScJI(?:3CreditableTaxThreeQuarters|4CreditableTaxFourthQuarter)C[12](?:EX|SP)\d+$/.test(field)
      && positive(value));
  }
  // RMC 36-2021 treats VAT withheld on government sales as creditable from 2021.
  const year = Number(periodEnd.slice(0, 4));
  if (year >= 2021) {
    if (formCode === '2550M') return positive(values['frm2550m:txtTax23C']);
    if (formCode === '2550Q') return positive(values['frm2550q:txtTax26D']);
  }
  return false;
}
