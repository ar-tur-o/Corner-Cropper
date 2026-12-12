<script setup lang="ts">
// The work area's main part: the canvas, and the cards pinned over its corners. On Import a
// drop zone takes its place.
import { onMounted, onUnmounted, ref } from 'vue';
import { currentStep } from '../../state/derived';
import { settings } from '../../state/settings';
import { ui } from '../../state/ui';
import { hasCanvas, isNarrow, toggleSidebar } from '../composables/layout';
import { mountCanvas } from '../workspace';
import CanvasToolbar from './CanvasToolbar.vue';
import ControlsDock from './ControlsDock.vue';
import DropZone from './DropZone.vue';

const host = ref<HTMLElement | null>(null);
const loupe = ref<HTMLCanvasElement | null>(null);

let unmount: (() => void) | undefined;
onMounted(() => { unmount = mountCanvas({ host: host.value!, loupe: loupe.value! }); });
onUnmounted(() => unmount?.());
</script>

<template>
  <section class="stage">
    <div ref="host" class="canvas-host"></div>
    <canvas ref="loupe" class="loupe" hidden></canvas>

    <DropZone v-if="currentStep.id === 'import'" />

    <template v-if="hasCanvas">
      <CanvasToolbar />
      <ControlsDock v-if="!ui.magnifying" />
    </template>

    <!-- Pinned top right, where the open sidebar's × sits: shows the sidebar again. In narrow windows the sidebar
         is a sheet along the bottom, so its × is far from here: the button stays and toggles it. -->
    <button v-if="isNarrow || !settings.sidebarOpen" class="tool glass show-side"
            :class="{ on: settings.sidebarOpen }" :aria-pressed="isNarrow ? settings.sidebarOpen : undefined"
            :title="`${settings.sidebarOpen ? 'Hide' : 'Show'} the sidebar (Ctrl+\\)`" :aria-label="`${settings.sidebarOpen ? 'Hide' : 'Show'} the sidebar`" @click="toggleSidebar">
      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><rect x="1.5" y="2.5" width="13" height="11" rx="1.5" fill="none" stroke="currentColor" /><rect x="10" y="3" width="4" height="10" fill="currentColor" /></svg>
    </button>

    <p v-if="ui.busy" class="canvas-chip">{{ ui.busy }}</p>
  </section>
</template>
