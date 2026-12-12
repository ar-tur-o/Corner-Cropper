// Start-up: load saved work, then start undo and autosave, then show the app.
import '@fontsource/ibm-plex-sans/latin-400.css';
import '@fontsource/ibm-plex-sans/latin-500.css';
import '@fontsource/ibm-plex-sans/latin-600.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/ibm-plex-mono/latin-500.css';
import './styles/index.css';

import { createApp } from 'vue';
import { applyLayoutVariables } from './config/layout';
import { startHistories } from './state/history';
import { settleStep } from './state/navigation';
import { restoreSaved, startAutosave } from './state/persistence';
import { reopenSavedImage } from './state/photo';
import { session } from './state/session';
import { settings } from './state/settings';
import { ui } from './state/ui';
import App from './ui/App.vue';
import { testHooks } from './ui/workspace';

declare global {
  interface Window {
    /** For the console and the end-to-end tests. */
    cornerCropper?: { session: typeof session; ui: typeof ui; settings: typeof settings } & typeof testHooks;
  }
}

async function start() {
  applyLayoutVariables();
  await restoreSaved();
  await reopenSavedImage();
  settleStep();
  // Only now, so loading saved work isn't itself an undo step or an autosave.
  startHistories();
  startAutosave();
  createApp(App).mount('#app');
  window.cornerCropper = { session, ui, settings, ...testHooks };
}

void start();
