<script setup lang="ts">
// Settings: app-wide preferences. They edit `settings` directly; autosave stores them.
import { ref } from 'vue';
import { settings, THEMES } from '../../state/settings';

const dialog = ref<HTMLDialogElement | null>(null);
const close = () => dialog.value?.close();

defineExpose({ open: () => dialog.value?.showModal() });
</script>

<template>
  <dialog ref="dialog" class="modal" @click.self="close">
    <form method="dialog" @submit.prevent="close">
      <h2>Settings</h2>

      <h3>Appearance</h3>
      <span id="theme-label" class="label-text">Theme</span>
      <div class="segmented wide" role="group" aria-labelledby="theme-label">
        <button v-for="option in THEMES" :key="option.id" type="button" :class="{ on: settings.theme === option.id }"
                :aria-pressed="settings.theme === option.id" @click="settings.theme = option.id">{{ option.label }}</button>
      </div>
      <p class="help">Device follows your system's light or dark setting.</p>

      <h3>Crop</h3>
      <label class="check" for="set-grid"><input id="set-grid" v-model="settings.showGrid" type="checkbox"> Grid across the page</label>
      <p class="help">Shows how the page will be straightened while you move its corners.</p>

      <button class="primary block" type="submit">Done</button>
    </form>
  </dialog>
</template>
