import { expect, test } from 'vitest';
import { projectDraftValues } from '#lib/ebirforms/draft-projection.ts';

test('combines independent penalties using the same calculations as Save draft', () => {
  const values = {
    'frm1601EQ:txtSurcharge': '100',
    'frm1601EQ:txtInterest': '50',
    'frm1601EQ:txtTotalPenalties': '100.00',
    'frm1601EQ:txtTaxRemittedPreviousReturn': '12.'
  };
  const result = projectDraftValues('1601EQ', values);
  expect(result['frm1601EQ:txtTotalPenalties']).toBe('150.00');
  expect(result['frm1601EQ:txtTotalAmountDue']).toBe('150.00');
  expect(result['frm1601EQ:txtTaxRemittedPreviousReturn']).toBe('12.');
  expect(values['frm1601EQ:txtTotalPenalties']).toBe('100.00');
});
