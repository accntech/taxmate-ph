<script lang="ts">
  let { model, id, type, class: classes }: {
    model: { checks: Record<string, boolean> };
    id: string;
    type: 'checkbox' | 'radio';
    class?: string;
  } = $props();
</script>

<input
  {type}
  disabled
  {id}
  aria-label={id.split(':').at(-1)}
  class={classes}
  data-field-id={id}
  data-print-control={type}
  checked={model.checks[id] ?? false}
/>
