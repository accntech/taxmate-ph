<script lang="ts">
  import { wrapperStyles } from "../field-errors/field-errors-wrapper.styles";

  import * as stylex from "@stylexjs/stylex";

  import * as FormPrimitive from "formsnap";

  let {
    sx,
    class: className = "",
    errorClasses = "",
    children,
    ...rest
  }: FormPrimitive.FieldErrorsProps & {
    class?: string;
    errorClasses?: string | null;
  } & { sx?: stylex.StyleXStyles } = $props();
</script>

<FormPrimitive.FieldErrors
  class={[stylex.attrs(wrapperStyles.root, sx).class, className]
    .flat(Infinity)
    .filter(Boolean)
    .join(" ")}
  {...rest}
>
  {#snippet children({ errors, errorProps })}
    {#if children}
      {@render children({ errors, errorProps })}
    {:else}
      {#each errors as error (error)}
        <div {...errorProps} class={[stylex.attrs(wrapperStyles.message).class, errorClasses]}>
          <span>{error}</span>
        </div>
      {/each}
    {/if}
  {/snippet}
</FormPrimitive.FieldErrors>
