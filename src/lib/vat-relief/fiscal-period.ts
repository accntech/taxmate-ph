import { monthNames } from './relief.js';

const quarterNames = ['First quarter', 'Second quarter', 'Third quarter', 'Fourth quarter'];

export function fiscalQuarterOptions(start: number) {
	return quarterNames.map((name, index) => {
		const first = (start - 1 + index * 3) % 12;
		return { value: String(index + 1), label: `${name} (${monthNames[first]}–${monthNames[(first + 2) % 12]})` };
	});
}

export function fiscalPeriodForMonth(month: string, start: number) {
	const [year, number] = month.split('-').map(Number);
	const offset = (number - start + 12) % 12;
	return {
		year: String(year + Number(start !== 1 && number >= start)),
		quarter: String(Math.floor(offset / 3) + 1)
	};
}

export function fiscalYearLabel(year: string, start: number) {
	return start === 1 ? year : `${Number(year) - 1}–${year}`;
}

export function fiscalQuarterMonths(year: string, quarter: string, start: number) {
	if (!/^\d{4}$/.test(year) || !/^[1-4]$/.test(quarter)) throw new Error('Choose a valid fiscal year and quarter.');
	const firstMonth = start - 1 + (Number(quarter) - 1) * 3;
	const firstYear = Number(year) - Number(start !== 1);
	return [0, 1, 2].map(offset => {
		const month = firstMonth + offset;
		return `${firstYear + Math.floor(month / 12)}-${String((month % 12) + 1).padStart(2, '0')}`;
	});
}

export function monthEndDate(month: string) {
	const [year, number] = month.split('-');
	return `${number}/${new Date(Date.UTC(Number(year), Number(number), 0)).getUTCDate()}/${year}`;
}
