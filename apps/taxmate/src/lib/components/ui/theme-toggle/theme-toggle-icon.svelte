<script lang="ts">
	import { untrack } from 'svelte';
	import { cubicOut } from 'svelte/easing';
	import { prefersReducedMotion, Tween } from 'svelte/motion';

	type Mode = 'system' | 'light' | 'dark';
	type Point = [x: number, y: number];
	type Curve = [control1X: number, control1Y: number, control2X: number, control2Y: number, x: number, y: number];
	type Line = [x1: number, y1: number, x2: number, y2: number, opacity: number];
	type Outline = [Point, ...Curve[]];
	type Shape = { outline: Outline; details: Line[] };

	let { mode }: { mode: Mode } = $props();

	// Each outline starts at the left and follows the same eight cubic segments.
	// Secondary strokes shorten and fade where the destination has fewer details.
	const shapes: Record<Mode, Shape> = {
		system: {
			outline: [
				[2, 9.5],
				[2, 6.5, 2, 4.5, 3.5, 3.5],
				[5, 2, 7, 2, 12, 2],
				[17, 2, 19, 2, 20.5, 3.5],
				[22, 4.5, 22, 6.5, 22, 9.5],
				[22, 13.5, 22, 15, 20.5, 16],
				[19, 17, 17, 17, 12, 17],
				[7, 17, 5, 17, 3.5, 16],
				[2, 15, 2, 13.5, 2, 9.5]
			],
			details: [
				[12, 13, 2, 13, 1],
				[12, 13, 22, 13, 1],
				[12, 17, 12, 22, 1],
				[12, 22, 8, 22, 1],
				[12, 22, 16, 22, 1],
				[4, 4, 4, 4, 0],
				[12, 2, 12, 2, 0],
				[20, 4, 20, 4, 0]
			]
		},
		light: {
			outline: [
				[7, 12],
				[7, 10.67, 7.53, 9.4, 8.46, 8.46],
				[9.4, 7.53, 10.67, 7, 12, 7],
				[13.33, 7, 14.6, 7.53, 15.54, 8.46],
				[16.47, 9.4, 17, 10.67, 17, 12],
				[17, 13.33, 16.47, 14.6, 15.54, 15.54],
				[14.6, 16.47, 13.33, 17, 12, 17],
				[10.67, 17, 9.4, 16.47, 8.46, 15.54],
				[7.53, 14.6, 7, 13.33, 7, 12]
			],
			details: [
				[4, 12, 2, 12, 1],
				[20, 12, 22, 12, 1],
				[12, 20, 12, 22, 1],
				[6.44, 17.56, 4.22, 19.78, 1],
				[17.56, 17.56, 19.78, 19.78, 1],
				[6.44, 6.44, 4.22, 4.22, 1],
				[12, 4, 12, 2, 1],
				[17.56, 6.44, 19.78, 4.22, 1]
			]
		},
		dark: {
			outline: [
				[2, 12],
				[2, 6.48, 6.48, 2, 12, 2],
				[13.7, 2, 9, 4.78, 9, 8.5],
				[9, 12.09, 11.91, 15, 15.5, 15],
				[19.22, 15, 22, 10.3, 22, 12],
				[22, 14.65, 20.95, 17.2, 19.07, 19.07],
				[17.2, 20.95, 14.65, 22, 12, 22],
				[9.35, 22, 6.8, 20.95, 4.93, 19.07],
				[3.05, 17.2, 2, 14.65, 2, 12]
			],
			details: [
				[2, 12, 2, 12, 0],
				[22, 12, 22, 12, 0],
				[12, 22, 12, 22, 0],
				[4.93, 19.07, 4.93, 19.07, 0],
				[19.07, 19.07, 19.07, 19.07, 0],
				[4.93, 4.93, 4.93, 4.93, 0],
				[12, 2, 12, 2, 0],
				[15.5, 15, 15.5, 15, 0]
			]
		}
	};

	const morph = new Tween({ shape: untrack(() => shapes[mode]), trace: 0 }, { easing: cubicOut });
	const path = $derived(formatOutline(morph.current.shape.outline));
	const trace = $derived(morph.current.trace % 1);
	const gap = $derived(0.22 * Math.sin(Math.PI * trace));

	function formatOutline([start, ...curves]: Outline) {
		return `M${start.join(' ')} ${curves.map(points => `C${points.join(' ')}`).join(' ')} Z`;
	}

	$effect(() => {
		const shape = shapes[mode];
		const duration = prefersReducedMotion.current ? 0 : 220;
		const current = untrack(() => morph.current);
		if (current.shape === shape) return;

		// Move one gap around the outline and close it when the stroke settles.
		void morph.set({ shape, trace: Math.floor(current.trace) + 1 }, { duration });
		return () => {
			// Cancel from the visible geometry before starting another morph.
			void morph.set(morph.current, { duration: 0 });
		};
	});
</script>

<svg
	width="100%"
	height="100%"
	viewBox="0 0 24 24"
	fill="none"
	stroke="currentColor"
	stroke-width="1.5"
	stroke-linecap="round"
	stroke-linejoin="round"
	aria-hidden="true"
	focusable="false"
>
	<path
		d={path}
		pathLength="1"
		stroke-dasharray={trace ? `${1 - gap} ${gap}` : undefined}
		stroke-dashoffset={trace ? -trace : undefined}
	/>
	{#each morph.current.shape.details as [x1, y1, x2, y2, opacity], index (index)}
		<line {x1} {y1} {x2} {y2} {opacity} />
	{/each}
</svg>
