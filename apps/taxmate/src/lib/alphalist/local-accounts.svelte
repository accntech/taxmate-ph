<script module lang="ts">
  export type LocalAccess = {
    enabled: boolean;
    username: string | null;
    administrator: boolean;
    operators: string[];
  };
</script>

<script lang="ts">
	import { ErrorState } from '#lib/components/ui/error-state/index.ts';
  import { invoke } from "@tauri-apps/api/core";
  import Logout from "@solar-icons/svelte/linear/logout-3";
  let { access, onstatus }: {
    access: LocalAccess;
    onstatus: (status: LocalAccess) => Promise<void>;
  } = $props();
  type Mode = "enable" | "add" | "change_password" | "disable" | "remove";
  let mode = $state<Mode | "">("");
  let name = $state(""), password = $state(""), next = $state(""), verify = $state("");
  let pending = $state(false), error = $state(""), message = $state("");
  const locked = $derived(access.enabled && !access.username);
  const confirming = $derived(mode === "enable" || mode === "add" || mode === "change_password");
  const titles: Record<Mode, string> = {
    enable: "Create local administrator",
    add: "Add operator",
    change_password: "Change password",
    disable: "Turn off local accounts",
    remove: "Remove operator",
  };

  function begin(nextMode: Mode | "", target = "") {
    mode = nextMode;
    name = target;
    password = next = verify = error = message = "";
  }

  async function run(action: Mode | "sign_in" | "sign_out") {
    if (pending) return;
    error = message = "";
    if (confirming && next !== verify) {
      error = "The new passwords don’t match.";
      return;
    }
    pending = true;
    try {
      const request = {
        action,
        username: name,
        password: action === "enable" || action === "add" ? next : password,
        replacement: next,
      };
      await onstatus(await invoke<LocalAccess>("alphalist_local_accounts", { request }));
      begin("");
      message = ({
        enable: "Local accounts enabled",
        add: "Operator added",
        change_password: "Password changed",
        disable: "Local accounts disabled",
        remove: "Operator removed",
        sign_in: "",
        sign_out: "",
      })[action];
    } catch (reason) {
      error = reason instanceof Error ? reason.message : String(reason);
      password = "";
    } finally {
      pending = false;
    }
  }
</script>

<section class="panel account-panel" class:sign-in={locked}>
  {#if locked}
    <h1>Sign in to Alphalist</h1>
    <p>Use a local account for this Windows workspace.</p>
  {:else}
    <h2>Local accounts</h2>
    {#if access.username}
      <p>Signed in as <strong>{access.username}</strong>{access.administrator ? " · Administrator" : " · Operator"}</p>
      <div class="actions">
        <button class="secondary" disabled={pending} onclick={() => begin("change_password")}>Change password</button>
        <button class="secondary taxmate-destructive-action" disabled={pending} onclick={() => run("sign_out")}>
          <Logout size={16} aria-hidden="true" />
          Sign out
        </button>
        {#if access.administrator}
          <button class="secondary" disabled={pending} onclick={() => begin("add")}>Add operator</button>
          <button class="secondary taxmate-destructive-action" disabled={pending} onclick={() => begin("disable")}>Turn off local accounts</button>
        {/if}
      </div>
      {#if access.administrator && access.operators.length}
        <ul class="operator-list">
          {#each access.operators as operator (operator)}
            <li>
              {operator}
              <button class="secondary taxmate-destructive-action" disabled={pending} aria-label={`Remove ${operator}`} onclick={() => begin("remove", operator)}>Remove</button>
            </li>
          {/each}
        </ul>
      {/if}
    {:else}
      <p>Require a password to open the workspace in Alphalist. Windows controls access to its saved files.</p>
      {#if !mode}
        <button class="secondary" disabled={pending} onclick={() => begin("enable")}>Enable local accounts</button>
      {/if}
    {/if}
  {/if}
  {#if error}<ErrorState variant="inline" description={error} />{/if}
  {#if message}<p role="status">{message}</p>{/if}
  {#if locked || mode}
    <form onsubmit={(event) => {
      event.preventDefault();
      if (locked) void run("sign_in");
      else if (mode) void run(mode);
    }}>
      {#if mode}<h3>{titles[mode]}</h3>{/if}
      <div class="form-fields">
        {#if locked || mode === "enable" || mode === "add"}
          <label>Username<input bind:value={name} autocomplete="username" required maxlength="40" /></label>
        {/if}
        {#if locked || mode === "change_password" || mode === "disable"}
          <label>{mode === "change_password" ? "Current password" : "Password"}
            <input type="password" bind:value={password} autocomplete="current-password" required maxlength="512" />
          </label>
        {/if}
        {#if confirming}
          <label>New password<input type="password" bind:value={next} autocomplete="new-password" minlength="12" maxlength="512" required /></label>
          <label>Confirm new password<input type="password" bind:value={verify} autocomplete="new-password" minlength="12" maxlength="512" required /></label>
        {/if}
      </div>
      {#if mode === "disable"}<p>Turning this off removes the local administrator and operator sign-ins.</p>{/if}
      {#if mode === "remove"}<p>Remove <strong>{name}</strong> from this device?</p>{/if}
      <div class="actions">
        <button class="primary" class:taxmate-destructive-action={mode === "disable" || mode === "remove"} disabled={pending}>{pending ? "Please wait…" : locked ? "Sign in" : mode && titles[mode]}</button>
        {#if mode}
          <button class="secondary" disabled={pending} type="button" onclick={() => begin("")}>Cancel</button>
        {/if}
      </div>
    </form>
  {/if}
</section>

<style>
  .account-panel { padding: 1.25rem; margin: 1rem 0; }
  .account-panel h2, .account-panel h3 { margin: 0 0 0.5rem; }
  .account-panel .actions { justify-content: flex-start; margin-top: 1rem; }
  .account-panel form { margin-top: 1rem; max-width: 40rem; }
  .sign-in { width: min(calc(100% - 2rem), 32rem); margin: 12vh auto; }
  .operator-list { list-style: none; padding: 0; }
  .operator-list li { display: flex; align-items: center; justify-content: space-between; max-width: 30rem; padding: 0.4rem 0; }
</style>
