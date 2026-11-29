export type PrintPaperSize = 'letter' | 'a4' | 'long' | 'legal'

export type PrintProfile = {
	size: PrintPaperSize
	label: string
	width: string
	height: string
	margin: string
	scale: string
	cssClass: string
}

export const printProfiles: PrintProfile[] = [
	{
		size: 'letter',
		label: 'Letter',
		width: '8.5in',
		height: '11in',
		margin: '0.55in 0.45in',
		scale: '0.75',
		cssClass: 'print-paper-letter'
	},
	{
		size: 'a4',
		label: 'A4',
		width: '210mm',
		height: '297mm',
		margin: '12mm 10mm',
		scale: '0.74',
		cssClass: 'print-paper-a4'
	},
	{
		size: 'long',
		label: 'Long',
		width: '8.5in',
		height: '13in',
		margin: '0.55in 0.45in',
		scale: '0.82',
		cssClass: 'print-paper-long'
	},
	{
		size: 'legal',
		label: 'Legal',
		width: '8.5in',
		height: '14in',
		margin: '0.55in 0.45in',
		scale: '0.82',
		cssClass: 'print-paper-legal'
	}
]

export function getPrintProfile(size: unknown): PrintProfile {
	return printProfiles.find((profile) => profile.size === size) ?? printProfiles[0]
}

const businessTaxPaperSizes: Partial<Record<string, PrintPaperSize>> = {
	'2550M': 'legal',
	'2550Q': 'legal',
	'2550Qv2024': 'legal',
	'2551': 'legal',
	'2551M': 'legal',
	'2551Qv2018': 'long',
	'2552': 'legal',
	'2552v2018': 'long',
	'2553': 'legal'
};

export function getReturnPrintPaperSize(code: string, preference: PrintPaperSize): PrintPaperSize {
	return businessTaxPaperSizes[code] ?? preference;
}
