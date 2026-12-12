import { describe, expect, it } from 'vitest';
import { emptyWorkspace, type Entry, type Filing } from '#lib/alphalist/lib/domain.ts';
import { planQapDrafts, type QapDraftPlan } from '#lib/alphalist/lib/qap-drafts.ts';
import type { CreatedReturn } from '#lib/ebirforms/created-returns.ts';
import { createInitialFormValues } from '#lib/forms/form-runtime.ts';

const profile = {
  id: 'cedar', taxpayerName: 'Cedar Trading', tin1: '999', tin2: '001', tin3: '111', branchCode: '00012',
  rdoCode: '039', address: '12 Cedar Street', address2: '', zipCode: '', contactNumber: '', category: 'P', email: ''
};
const january: Filing = { id: 'jan', form: '1601EQ', year: 2026, month: 1, amended: false, profileId: profile.id };
const february = { ...january, id: 'feb', month: 2 };
const march = { ...january, id: 'mar', month: 3 };
function payee(filing = january, atc = 'WI010', base = '15000', tax = '750'): Entry {
  return { id: filing.id + atc, filingId: filing.id, schedule: 'D1', values: {
    registered_name: 'TEST CONSULTING', tin: '987654321', branch_code: '0005', atc_code: atc,
    income_payment: base, tax_rate: '5.00', actual_amt_wthld: tax
  } };
}
function data(entries = [payee()], filings = [january]) {
  return { ...emptyWorkspace(), filings, entries };
}
function draft(plan: QapDraftPlan): CreatedReturn {
  if (!plan.change) throw new Error(plan.warning || 'No change');
  return { id: plan.code, status: 'Draft', updatedAt: 10, finalFlag: '0', ...plan.change };
}

describe('QAP linked drafts', () => {
  it('uses each active month once, prefers amendments and keeps monthly remittances separate', () => {
    const amended = { ...january, amended: true, id: 'replacement' };
    const other = { ...march, id: 'other', profileId: 'other-branch' };
    const april = { ...march, id: 'apr', month: 4 };
    const filings = [january, amended, february, march, other, april];
    const source = data([...filings.map(f => payee(f)), { ...payee(), schedule: 'D2' }], filings);
    const [eq, monthly] = planQapDrafts(source, february, profile, [], []).map(draft);
    expect(eq.values).toMatchObject({
      'frm1601EQ:txtTaxBase13': '45000.00', 'frm1601EQ:txtTotalTaxesWithheld': '2250.00',
      'frm1601EQ:txtTotalRemittances': '0.00', 'frm1601EQ:txtTotalAmountDue': '2250.00'
    });
    expect(eq.values['frm1601EQ:txtATC14']).toBeUndefined();
    expect(monthly.returnPeriod).toBe('202602');
    expect(monthly.values['frm0619E:txtTax14']).toBe('750.00');
    expect(planQapDrafts(source, march, profile, [eq, monthly], [])).toMatchObject([{ record: eq }]);
    expect(planQapDrafts(source, february, profile, [eq, monthly], []).every(p => !p.change && !p.warning)).toBe(true);
  });

  it('keeps manual rows, payments and penalties on merge and removal, then allows new payments', () => {
    const manual: CreatedReturn = {
      id: 'manual', taxpayerId: profile.id, formCode: '1601EQ', returnPeriod: '2026Q1', status: 'Draft', finalFlag: '0', updatedAt: 1,
      values: { ...createInitialFormValues(profile), 'frm1601EQ:txtYear': '2026', 'frm1601EQ:optQuarter': 'Q1',
        'frm1601EQ:txtATC13': 'WI020', 'frm1601EQ:txtTaxBase13': '10000', 'frm1601EQ:txtRemittanceFirstMonth': '400',
        'frm1601EQ:txtInterest': '30' }
    };
    const linked = planQapDrafts(data(), january, profile, [manual], []).map(draft);
    expect(linked[0].values['frm1601EQ:txtATC14']).toBe('WI010');
    const empty = planQapDrafts(data([], []), january, profile, linked, []).map(draft);
    expect(empty[0].values).toMatchObject({
      'frm1601EQ:txtATC13': 'WI020', 'frm1601EQ:txtTaxBase13': '10000', 'frm1601EQ:txtATC14': '',
      'frm1601EQ:txtRemittanceFirstMonth': '400', 'frm1601EQ:txtInterest': '30', 'frm1601EQ:optTaxesWithheld': 'Y'
    });
    expect(empty[1].values['frm0619E:txtTax14']).toBe('0.00');
    expect(planQapDrafts(data(), january, profile, empty, []).map(draft).map(r => r.values)).toEqual(linked.map(r => r.values));
  });

  it('clears the calculated rate when one linked ATC drops out of an active quarter', () => {
    const linked = planQapDrafts(data([payee(), payee(january, 'WI020')]), january, profile, [], []).map(draft);
    const [remaining] = planQapDrafts(data(), january, profile, linked, []).map(draft);
    expect(remaining.values).toMatchObject({
      'frm1601EQ:txtATC13': 'WI010', 'frm1601EQ:txtATC14': '', 'frm1601EQ:txtTaxRate14': '',
      'frm1601EQ:txtTaxBase14': '', 'frm1601EQ:txtTaxWithheld14': '0.00'
    });
  });

  it('protects fields edited after sync and unrelated manually entered withholding', () => {
    const [eq, monthly] = planQapDrafts(data(), january, profile, [], []).map(draft);
    eq.values['frm1601EQ:txtTaxBase13'] = '444.00';
    monthly.values['frm0619E:txtTax14'] = '333.00';
    const edited = planQapDrafts(data(), january, profile, [eq, monthly], []);
    expect(edited.every(p => !p.change && p.warning?.includes('edited'))).toBe(true);
    delete eq.qapSource;
    delete monthly.qapSource;
    const manual = planQapDrafts(data(), january, profile, [eq, monthly], []);
    expect(manual.every(p => !p.change && p.warning?.includes('manual'))).toBe(true);
  });

  it('respects a manual withholding choice on an existing draft and flags edits to an automatic choice', () => {
    const [eq, monthly] = planQapDrafts(data(), january, profile, [], []).map(draft);
    eq.values['frm1601EQ:optTaxesWithheld'] = 'N';
    delete monthly.qapSource;
    monthly.values['frm0619E:txtTax14'] = '';
    const [blocked, linked] = planQapDrafts(data(), january, profile, [eq, monthly], []);
    expect(blocked.warning).toContain('edited');
    expect(blocked.change).toBeUndefined();
    const [empty] = planQapDrafts(data([]), january, profile, [draft(linked)], []);
    expect(empty.change?.values['frm0619E:optWithheld']).toBe('Y');
  });

  it('requires approval per filed period and reuses an amended draft on later edits', () => {
    const history = [{ formCode: '1601EQ', returnPeriod: '2026Q1', tin: '9990011110012' },
      { formCode: '0619E', returnPeriod: '202601', tin: '99900111100012' }];
    const pending = planQapDrafts(data(), january, profile, [], history);
    expect(pending.every(p => p.confirm && !p.change)).toBe(true);
    const [eq, month] = planQapDrafts(data(), january, profile, [], history, '0619E');
    expect(eq.confirm).toBe(true);
    const amended = draft(month);
    expect(amended.values['frm0619E:optAmend']).toBe('Y');
    const again = planQapDrafts(data(), january, profile, [amended], history);
    expect(again[1].record).toBe(amended);
    expect(again[1].confirm).toBeUndefined();
    expect(again[1].change).toBeUndefined();
  });

  it('blocks archived, final, ambiguous and mismatched drafts', () => {
    const [eq] = planQapDrafts(data(), january, profile, [], []).map(draft);
    for (const records of [[{ ...eq, archived: true }], [{ ...eq, status: 'Final' as const }], [eq, { ...eq, id: 'second' }],
      [{ ...eq, values: { ...eq.values, 'frm1601EQ:txtBranchCode': '00004' } }]]) {
      const [plan] = planQapDrafts(data(), january, profile, records, []);
      expect(plan.change).toBeUndefined();
      expect(plan.warning).toBeTruthy();
    }
  });

  it('flags overflow, ATC mismatch and rounding without truncating or blocking the monthly draft', () => {
    for (const [entries, warning] of [
      [Array.from({ length: 7 }, (_, i) => payee(january, 'WI01' + i)), /six ATC/],
      [[payee(january, 'WI999')], /rate/],
      [[payee(january, 'WI010', '15000', '749.99')], /rounding/]
    ] as const) {
      const [eq, monthly] = planQapDrafts(data([...entries]), january, profile, [], []);
      expect(eq.change).toBeUndefined();
      expect(eq.warning).toMatch(warning);
      expect(monthly.change).toBeDefined();
    }
  });
});
