import { syncRecords } from './device-sync';

let projecting = false;

// Keep the editor runtime out of startup. Jobs are durable and replayed until
// the native transaction accepts the exact revision that was calculated.
export async function projectSyncJobs(jobs: { id: string; value: unknown }[]) {
  if (projecting || !jobs.length) return;
  projecting = true;
  try {
    const { projectDraftValues } = await import('#lib/ebirforms/draft-projection.ts');
    for (const job of jobs) {
      const draft = job.value as { formCode: string; values: Record<string, string> };
      if (draft.formCode !== '1601EQ') continue;
      await syncRecords('project', job.id, undefined, projectDraftValues(draft.formCode, draft.values));
    }
  } finally {
    projecting = false;
  }
}
