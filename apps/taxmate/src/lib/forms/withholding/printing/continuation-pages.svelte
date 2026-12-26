<script lang="ts">
  import type { PrintContinuation } from '#lib/printing/withholding-print-model.ts';

  let { code, model }: {
    code: string;
    model: { taxpayerName: string; tin: string; continuations: PrintContinuation[] };
  } = $props();
</script>

{#each model.continuations as continuation (continuation.id)}
  <div class="withholding-print-page-content wh-continuation-page" data-source-page="continuation">
    <section class="original-continuation withholding-print-continuation">
      <h2>BIR Form {code} — {continuation.title}</h2>
      <p><span data-print-value="">{model.taxpayerName}</span> · TIN <span data-print-value="">{model.tin}</span></p>
      <table>
        <thead>
          <tr>
            <th scope="col">Item</th>
            {#each continuation.columns as column, index (index)}
              <th scope="col">{column}</th>
            {/each}
          </tr>
        </thead>
        <tbody>
          {#each continuation.rows as row (row.id)}
            <tr>
              <td>{row.label}</td>
              {#each row.cells as cell (cell.id)}
                <td data-field-id={cell.id}>{cell.value}</td>
              {/each}
            </tr>
          {/each}
        </tbody>
      </table>
    </section>
  </div>
{/each}
