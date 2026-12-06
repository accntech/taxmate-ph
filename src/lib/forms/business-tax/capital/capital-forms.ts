import { iaetForm } from './capital-iaet';
import { realPropertyForm } from './capital-real-property';
import { annualStockForms } from './capital-stock-annual';
import { stockTransactionForms } from './capital-stock-transaction';
import type { BusinessTaxDefinition } from '../types';

export const capitalTaxForms: BusinessTaxDefinition[] = [
	iaetForm,
	realPropertyForm,
	...stockTransactionForms,
	...annualStockForms
];
