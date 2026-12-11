<script lang="ts">
  import { ErrorState } from "../error-state";

  import { auditPanel } from "./audit-panel.styles";

  import * as stylex from "@stylexjs/stylex";
  import { AuditSection } from "../audit-section";
  import type { AuditInfo } from "../types/audit";

  type AuditLoadState =
    | { kind: "idle" }
    | { kind: "loading" }
    | { kind: "error"; message: string }
    | { kind: "loaded"; data: AuditInfo | null };

  type Props = {
    state: AuditLoadState;
    animationDelay?: string;
    onRetry?: () => void;
  };

  let { state, animationDelay = "130ms", onRetry }: Props = $props();
</script>

{#if state.kind === "loading" || state.kind === "idle"}
  <div class={[stylex.attrs(auditPanel.loadingPanel).class]}>
    <div class={[stylex.attrs(auditPanel.loadingHeader).class]}>
      <div
        class={[
          stylex.attrs(auditPanel.loadingTitle).class,
          "skeleton skeleton-line sm",
        ]}
      ></div>
    </div>
    <div class={[stylex.attrs(auditPanel.loadingRows).class]}>
      {#each Array(2) as _, i (i)}
        <div class={[stylex.attrs(auditPanel.loadingRow).class]}>
          <div
            class={[
              stylex.attrs(auditPanel.loadingLabel).class,
              "skeleton skeleton-line",
            ]}
          ></div>
          <div
            class={[
              stylex.attrs(auditPanel.loadingValue).class,
              "skeleton skeleton-line",
            ]}
          ></div>
        </div>
      {/each}
    </div>
  </div>
{:else if state.kind === "error"}
  <ErrorState variant="inline" title="Could not load audit" description={state.message} {onRetry} />
{:else if state.data}
  <AuditSection audit={state.data} {animationDelay} />
{/if}
