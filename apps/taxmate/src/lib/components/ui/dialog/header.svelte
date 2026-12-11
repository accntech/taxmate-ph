<script lang="ts">
  let { title, description, titleId, descId }: {
    title?: string;
    description?: string;
    titleId: string;
    descId: string;
  } = $props();
</script>

{#if title}
  <h2 id={titleId} class="taxmate-modal-title">{title}</h2>
{/if}
{#if description}
  <p id={descId} class="taxmate-modal-description">{description}</p>
{/if}
