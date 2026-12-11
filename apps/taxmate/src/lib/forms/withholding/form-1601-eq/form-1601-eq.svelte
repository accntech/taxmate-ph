<script lang="ts">
	import '../../shared/editor/form-editor-layout.css';
	import type { Snippet } from 'svelte';
	import type { FormDefinition } from '#lib/forms/index.ts';
	import Form1601EQEditor from './form-1601-eq-editor.svelte';

	type Props = {
		definition: FormDefinition;
		values: Record<string, string>;
		errors?: Record<string, string>;
		onvaluechange?: (patch: Record<string, string>) => void;
		taxpayerInformation?: Snippet;
	};

	let { definition, values = $bindable(), errors = {}, onvaluechange, taxpayerInformation }: Props = $props();
</script>

<Form1601EQEditor {definition} bind:values {errors} {onvaluechange} {taxpayerInformation} />
