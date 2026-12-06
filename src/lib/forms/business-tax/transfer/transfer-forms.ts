import { donorTaxForms } from './transfer-donor';
import { estateTaxForms } from './transfer-estate';
import type { BusinessTaxDefinition } from '../types';

export const transferTaxForms: BusinessTaxDefinition[] = [...donorTaxForms, ...estateTaxForms];
