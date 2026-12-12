// Saving a file. Inside Claude's artifact viewer, which blocks a page's own downloads, files
// are saved through its downloads API; everywhere else a link does it.

import { ref } from 'vue';
import { downloadWithLink } from '../../media/files';

interface Downloads { save(file: { filename: string; data: Blob }): Promise<void> }
interface ClaudeHost { use?(name: 'downloads'): Promise<Downloads | null> }

const host = (window as unknown as { claude?: ClaudeHost }).claude;
let downloads: Downloads | null = null;

/** Whether saving can work here: always outside Claude, and inside it once the API is available. */
export const canSave = ref(!host);
host?.use?.('downloads').then((namespace) => {
  downloads = namespace;
  canSave.value = !!namespace;
}).catch(() => { canSave.value = false; });

/** Save `data` as `filename`. Resolves to false if it didn't go through (and not because the person said no). */
export async function saveFile(filename: string, data: Blob): Promise<boolean> {
  if (!downloads) {
    downloadWithLink(filename, data);
    return true;
  }
  try {
    await downloads.save({ filename, data });
    return true;
  } catch (error) {
    return (error as { code?: string })?.code === 'declined';
  }
}
