<script lang="ts">
  let { model, id, label, class: classes, size, maxlength }: {
    model: { text: Record<string, string> };
    id: string;
    label?: string;
    class?: string;
    size?: number;
    maxlength?: number;
  } = $props();
</script>

<input
  type="text"
  readonly
  {id}
  aria-label={label ?? id.split(':').at(-1)}
  class={classes}
  {size}
  {maxlength}
  data-field-id={id}
  data-print-control="text"
  data-print-value=""
  value={model.text[id] ?? ''}
/>
