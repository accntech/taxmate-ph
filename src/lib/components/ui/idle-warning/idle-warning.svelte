<script lang="ts">
  import { Button } from "../button/base";
  import { idleWarning } from "./idle-warning.styles";

  import Logout from "@solar-icons/svelte-v2/linear/logout-3";
  import { Dialog } from "../dialog/base";

  type Props = {
    open: boolean;
    remainingSeconds: number;
    onstay: () => void;
    onsignout: () => void;
  };

  let { open, remainingSeconds, onstay, onsignout }: Props = $props();

  function onOpenChange(next: boolean) {
    if (!next && open) onstay();
  }
</script>

<Dialog
  {open}
  {onOpenChange}
  size="sm"
  closedByBackdrop={false}
  title="Still there?"
  description="You'll be signed out in {remainingSeconds}s due to inactivity."
>
  {#snippet footer()}
    <Button variant="destructive-soft" onclick={onsignout}>
      <Logout size={16} aria-hidden="true" />
      Sign out now
    </Button>
    <Button
      type="button"
      variant="accent-soft"
      sx={idleWarning.stayButton}
      onclick={onstay}
    >
      Stay signed in
    </Button>
  {/snippet}
</Dialog>
