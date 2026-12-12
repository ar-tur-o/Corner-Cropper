// App-wide keyboard shortcuts. The canvas handles its own keys (see canvas/crop-canvas.ts).

import { redo, undo } from '../../state/history';
import { setActiveHandle, ui } from '../../state/ui';
import { hasCanvas, toggleControls, toggleSidebar } from './layout';

export function listenForShortcuts() {
  const onKeyDown = (event: KeyboardEvent) => {
    const target = event.target as HTMLElement;
    const typing = ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName);
    if (typing || document.querySelector('dialog[open]') || ui.gesture === 'drag') return;
    const command = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();

    if (command && event.key === '\\') { event.preventDefault(); toggleSidebar(); return; }
    if (command && key === 'z') { event.preventDefault(); if (event.shiftKey) redo(); else undo(); return; }
    if (command && key === 'y') { event.preventDefault(); redo(); return; }
    if (event.key === '?' && hasCanvas.value) { event.preventDefault(); toggleControls(); return; }
    if (event.key === 'Escape' && ui.activeHandle) setActiveHandle(null);
  };
  window.addEventListener('keydown', onKeyDown);
  return () => window.removeEventListener('keydown', onKeyDown);
}
