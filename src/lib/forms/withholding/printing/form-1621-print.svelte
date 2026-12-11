<script lang="ts">
	import pageOne from './artwork/form-1621-2019-page-1.png?inline';
	import pageTwo from './artwork/form-1621-2019-page-2.png?inline';
	import { formatPrintAmount, formatPrintPaymentAmount } from '#lib/printing/print-amount.ts';
	import { formatFiveDigitBranchCode } from '#lib/profiles/profile.ts';
	import { getWithholdingDefinition, withholdingSchedules, withholdingSchedulesEnabled } from '../withholding-definitions';

	let { values }: { values: Record<string, string> } = $props();

	type Box = readonly [left: number, right: number, top: number, bottom: number];
	const definition = getWithholdingDefinition('1621')!;
	const scheduleFields = ['txtEstateName', 'txtEstateTin', 'dateOfDeath', 'txtWithdrawn', 'txtTaxWithheld', 'dateWithheld'];
	// Positions are PDF points measured from the top left of the supplied 612 × 936 page.
	const partTwoCuts = [380, 400, 421, 442, 463, 484, 511, 532, 553, 573, 595];
	const paymentRows = [[727, 748], [748, 768], [768, 789], [800, 819]];
	const binaryChoices = [['optAmend', 305, 349, 150], ['optWithheld', 406, 449, 150], ['optCategory', 447, 519, 287]] as const;
	const scheduleRules = [17.6, 45, 175, 248, 334, 420, 521, 594.45];
	// The source's last four columns are slightly wider than the preceding cells.
	const identityRules = [
		17.60, 32.45, 46.75, 61.15, 75.45, 89.75, 104.15, 118.40, 132.70, 147.10,
		161.35, 175.65, 190.05, 204.35, 218.65, 233.05, 247.35, 261.60, 276.00, 290.40,
		304.65, 318.95, 333.35, 347.75, 362.05, 376.35, 390.75, 405.15, 419.45, 433.85,
		448.10, 462.40, 476.80, 491.10, 505.35, 519.65, 534.05, 549.05, 564.15, 579.30, 594.45
	];
	const secondAddressRules = identityRules.slice(0, 32);
	const tinSegments = $derived(['txtTIN1', 'txtTIN2', 'txtTIN3'].map(text).concat(
		text('txtBranchCode') ? formatFiveDigitBranchCode(text('txtBranchCode')) : ''
	));
	const tin = $derived(tinSegments.filter(Boolean).join('-'));
	const printedAddress = $derived.by(() => {
		const [first, remaining] = splitAddressLine(text('txtAddress'), identityRules.length - 1);
		const [second, overflow] = splitAddressLine([remaining, text('txtAddress2')].filter(Boolean).join(' '), secondAddressRules.length - 1);
		return { first, second, overflow };
	});
	const printableRows = $derived.by(() => {
		if (!withholdingSchedulesEnabled(definition, values)) return [];
		const schedule = withholdingSchedules(definition, values).find(({ id }) => id === 'estate-withdrawals');
		return (schedule?.rows ?? []).flatMap(({ fields }, index) =>
			fields.some(({ id, readonly }) => !readonly && values[id]?.trim()) ? [index + 1] : []
		);
	});
	const supplement = $derived(text('txtPaymentBank26'));
	const schedulePages = $derived(Array.from(
		{ length: Math.max(supplement || printedAddress.overflow ? 1 : 0, Math.ceil(Math.max(0, printableRows.length - 5) / 18)) },
		(_, index) => printableRows.slice(5 + index * 18, 5 + (index + 1) * 18)
	));

	function text(name: string) {
		return values[definition.prefix + name]?.trim() ?? '';
	}

	function splitAddressLine(value: string, capacity: number): [line: string, remaining: string] {
		const normalized = value.trim().replace(/\s+/g, ' ');
		const characters = [...normalized];
		if (characters.length <= capacity) return [normalized, ''];
		const wordBreak = characters.lastIndexOf(' ', capacity);
		const breakAt = wordBreak > 0 ? wordBreak : capacity;
		return [characters.slice(0, breakAt).join(''), characters.slice(breakAt).join('').trimStart()];
	}

	function amount(name: string) {
		return formatPrintAmount(text(name));
	}

	function date(name: string) {
		return text(name).replace(/^(\d{4})-(\d{2})-(\d{2})$/, '$2/$3/$1');
	}

	function digits(value: string) {
		return value.replace(/\D/g, '');
	}

	function boxStyle([left, right, top, bottom]: Box, fontSize: number) {
		return `left:${left / 612 * 100}%;top:${top / 936 * 100}%;width:${(right - left) / 612 * 100}%;height:${(bottom - top) / 936 * 100}%;font-size:${fontSize}px`;
	}

	function markBox(x: number, y: number): Box {
		return [x, x + 14, y, y + 12];
	}
</script>

{#snippet fieldValue(id: string, box: Box, value: string, align: 'left' | 'center' | 'right' = 'left')}
	{#if value}
		<span class="form-1621-overlay" data-form-1621-field={id} style={boxStyle(box, Math.min(12, (box[1] - box[0] - 2) * 2 / value.length))} style:text-align={align}>
			{value}
		</span>
	{/if}
{/snippet}

{#snippet boxes(id: string, box: Box, value: string, count: number, alignRight = false, columns = `repeat(${count}, 1fr)`)}
	{@const characters = Array.from(value)}
	{#if characters.length > count}
		{@render fieldValue(id, box, value, alignRight ? 'right' : 'center')}
	{:else if value}
		{@const padded = alignRight ? [...Array<string>(count - characters.length).fill(' '), ...characters] : characters}
		<span class="form-1621-overlay form-1621-comb" data-form-1621-field={id} aria-label={value} style={boxStyle(box, 12)} style:grid-template-columns={columns}>
			{#each padded as character, index (index)}
				<span>{character}</span>
			{/each}
		</span>
	{/if}
{/snippet}

{#snippet identityBoxes(id: string, top: number, bottom: number, rules = identityRules, value = text(id))}
	{@const columns = rules.slice(1).map((right, index) => `${right - rules[index]}fr`).join(' ')}
	{@render boxes(id, [rules[0], rules[rules.length - 1], top, bottom], value, rules.length - 1, false, columns)}
{/snippet}

{#snippet printedAmount(id: string, [left, decimalStart, decimalEnd, right]: readonly number[], top: number, bottom: number, value = amount(id))}
	{#if value}
		{@const [whole, fraction] = value.replaceAll(',', '').split('.')}
		{@render boxes(id, [left, decimalStart, top, bottom], whole, Math.round((decimalStart - left) / 14.4), true)}
		{@render boxes(`${id}-centavos`, [decimalEnd, right, top, bottom], fraction, 2)}
	{/if}
{/snippet}

<article class="withholding-print-page-content form-1621-image-page" data-form-code="1621" data-source-page="1">
	<img data-form-1621-artwork src={pageOne} alt="BIR Form 1621, January 2019, page 1">
	{@render boxes('txtYear', [32, 90, 147, 166], text('txtYear'), 4)}
	{#each [117, 161, 204, 248] as x, index (x)}
		{#if text('optQuarter') === `Q${index + 1}`}{@render fieldValue('optQuarter', markBox(x, 150), 'X', 'center')}{/if}
	{/each}
	{#each binaryChoices as [id, first, second, top] (id)}
		{@const value = text(id)}
		{#if value}
			{@render fieldValue(id, markBox(value === 'Y' || value === 'P' ? first : second, top), 'X', 'center')}
		{/if}
	{/each}
	{@render boxes('txtSheets', [522, 551, 147, 166], text('txtSheets'), 2, true)}
	{#each [[233, 276], [291, 334], [349, 391], [406, 477]] as [left, right], index (left)}
		{@render boxes(`tin-${index + 1}`, [left, right, 181, 201], tinSegments[index], index === 3 ? 5 : 3)}
	{/each}
	{@render boxes('txtRDOCode', [549, 594, 181, 201], text('txtRDOCode'), 3)}
	{@render identityBoxes('txtTaxpayerName', 213, 231)}
	{@render identityBoxes('txtAddress', 244, 263, identityRules, printedAddress.first)}
	{@render identityBoxes('txtAddress2', 264, 284, secondAddressRules, printedAddress.second)}
	{@render boxes('txtZipCode', [534, 594, 264, 283], text('txtZipCode'), 4)}
	{@render fieldValue('txtTelNum', [104, 276, 284, 304], text('txtTelNum'))}
	{@render fieldValue('txtEmail', [104, 594, 306, 325], text('txtEmail'))}
	{@render printedAmount('txt13Base', [104, 276, 290, 319], 359, 380)}
	{@render printedAmount('txt13Tax', [391, 549, 564, 594], 359, 380)}
	{#each partTwoCuts.slice(1) as bottom, index (bottom)}
		{@const item = index + 14}
		{#if item !== 16 || text('optAmend') === 'Y'}
			{@render printedAmount(`txt${item}`, [391, 549, 564, 594], item === 19 ? 493 : partTwoCuts[index], bottom)}
		{/if}
	{/each}
	{@render fieldValue('txtSignatory', [160, 452, 630, 661], text('txtSignatory'), 'center')}
	{@render fieldValue('txtAccreditation', [133, 275, 681, 701], text('txtAccreditation'))}
	{@render fieldValue('dateAccreditationIssue', [348, 434, 681, 701], date('dateAccreditationIssue'), 'center')}
	{@render fieldValue('dateAccreditationExpiry', [506, 594, 681, 701], date('dateAccreditationExpiry'), 'center')}
	{#each paymentRows as [top, bottom], index (top)}
		{@const item = index + 24}
		{@const amountId = `txtPaymentAmount${item}`}
		{#if item !== 26}{@render fieldValue(`txtPaymentBank${item}`, [119, 190, top, bottom], text(`txtPaymentBank${item}`))}{/if}
		{@render fieldValue(`txtPaymentNumber${item}`, [190, 276, top, bottom], text(`txtPaymentNumber${item}`))}
		{@render fieldValue(`datePayment${item}`, [276, 391, top, bottom], date(`datePayment${item}`), 'center')}
		{@render printedAmount(amountId, [391, 549, 564, 594], top, bottom, formatPrintPaymentAmount(text(amountId)))}
	{/each}
	{@render fieldValue('txtPaymentOther27', [19, 118, 800, 819], text('txtPaymentOther27'))}
	{@render fieldValue('txtReceiptDetails', [20, 390, 832, 850], text('txtReceiptDetails'))}
</article>

<article class="withholding-print-page-content form-1621-image-page" data-form-code="1621" data-source-page="2">
	<img data-form-1621-artwork src={pageTwo} alt="BIR Form 1621, January 2019, page 2 with Schedule 1 and instructions">
	{@render boxes('page2-tin', [18, 218, 110, 128], digits(tin), 14)}
	{@render identityBoxes('page2-name', 110, 127, identityRules.slice(14), text('txtTaxpayerName'))}
	{#each Array.from({ length: 5 }, (_, index) => printableRows[index]) as row, index (index)}
		{@const top = 186 + index * 13.35}
		{#each scheduleFields as field, column (field)}
			{@const id = field + (row ?? `-empty-${index + 1}`)}
			{@const monetary = column === 3 || column === 4}
			{@render fieldValue(id, [scheduleRules[column + 1], scheduleRules[column + 2], top, top + 13.35],
				monetary ? amount(id) : column === 2 || column === 5 ? date(id) : text(id), monetary ? 'right' : column === 0 ? 'left' : 'center')}
		{/each}
	{/each}
	{@render fieldValue('txtScheduleBase', [335, 420, 253, 267], amount('txtScheduleBase'), 'right')}
	{@render fieldValue('txtScheduleTax', [421, 521, 253, 267], amount('txtScheduleTax'), 'right')}
</article>

{#snippet field(label: string, value: string)}
	<div>
		<dt>{label}</dt>
		<dd>{value}</dd>
	</div>
{/snippet}

{#each schedulePages as rows, pageIndex (pageIndex)}
	<article class="withholding-print-page-content form-1621-continuation" data-form-code="1621" data-source-page={pageIndex + 3}>
		<header class="form-1621-continuation-header">
			<div><p>BIR Form No.</p><strong>1621</strong><p>January 2019</p></div>
			<div><h1>{rows.length ? 'Schedule 1 continuation' : 'Supplemental details'}</h1><p>TaxMate · {['Filing period', text('txtYear'), text('optQuarter')].filter(Boolean).join(' ')}</p></div>
		</header>
		<dl class="form-1621-continuation-identity">
			{@render field('TIN', tin)}
			{@render field('Withholding agent’s name', text('txtTaxpayerName'))}
		</dl>
		{#if pageIndex === 0 && (supplement || printedAddress.overflow)}
			<dl class="form-1621-continuation-extra">
				{#if printedAddress.overflow}{@render field('9 Registered address (continued)', printedAddress.overflow)}{/if}
				{#if supplement}{@render field('26 Tax debit memo bank or agency', supplement)}{/if}
			</dl>
		{/if}
		{#if rows.length}
			<h2>Part IV · Schedule</h2>
			<table aria-label="Schedule 1 — Details of tax withheld">
				<caption>Schedule 1 — Details of tax withheld (continued)</caption>
				<colgroup>
					{#each scheduleRules.slice(1) as right, index (right)}
						<col style:width={`${(right - scheduleRules[index]) / (scheduleRules[scheduleRules.length - 1] - scheduleRules[0]) * 100}%`}>
					{/each}
				</colgroup>
				<thead>
					<tr>
						<th scope="col">No.</th>
						<th scope="col">Name of estate</th>
						<th scope="col">TIN</th>
						<th scope="col">Date of death</th>
						<th scope="col" class="form-1621-amount">Withdrawn amount</th>
						<th scope="col" class="form-1621-amount">Tax withheld</th>
						<th scope="col">Date withheld</th>
					</tr>
				</thead>
				<tbody>
					{#each rows as row, position (row)}
						<tr>
							<th scope="row">{6 + pageIndex * 18 + position}</th>
							{#each scheduleFields as field, column (field)}
								<td class={{ 'form-1621-amount': column === 3 || column === 4 }}>
									{column === 3 || column === 4 ? amount(field + row) : column === 2 || column === 5 ? date(field + row) : text(field + row)}
								</td>
							{/each}
						</tr>
					{/each}
				</tbody>
				{#if pageIndex === schedulePages.length - 1}
					<tfoot>
						<tr>
							<th scope="row" colspan="4">6 Quarter totals carried to Part II, Item 13</th>
							<td class="form-1621-amount">{amount('txtScheduleBase')}</td>
							<td class="form-1621-amount">{amount('txtScheduleTax')}</td>
							<td></td>
						</tr>
					</tfoot>
				{/if}
			</table>
		{/if}
	</article>
{/each}
