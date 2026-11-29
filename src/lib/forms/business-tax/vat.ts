import { legacyVatForm } from './vat-legacy';
import { revisedVat } from './vat-revised';

export const vatForms = [legacyVatForm('2550M'), legacyVatForm('2550Q'), revisedVat];
