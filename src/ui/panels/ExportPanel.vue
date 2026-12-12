<script setup lang="ts">
import { computed } from 'vue';
import { ASPECT_PRESETS, MAX_MARGIN, MAX_OUTPUT_SIDE, MIN_MARGIN } from '../../domain/output';
import { exportLayout, layoutAtScale, pageRatio } from '../../state/photo';
import { FORMATS, MARGIN_CONTENTS, SCALES, settings } from '../../state/settings';
import { ui } from '../../state/ui';
import { downloadOutput } from '../composables/preview';
import { canSave } from '../composables/saving';

const output = settings.output;

/** A number field's model that ignores empty or unfinished input and keeps values in range. */
function numberModel(get: () => number, set: (value: number) => void, min: number, max: number) {
  return computed({
    get,
    set: (value: number | string) => {
      const number = typeof value === 'number' ? value : Number.parseFloat(value);
      if (Number.isFinite(number)) set(Math.min(max, Math.max(min, number)));
    },
  });
}

const marginX = numberModel(() => output.marginX, (value) => { output.marginX = value; }, MIN_MARGIN, MAX_MARGIN);
const marginY = numberModel(() => output.marginY, (value) => { output.marginY = value; }, MIN_MARGIN, MAX_MARGIN);
const customWidth = numberModel(() => output.customWidth, (value) => { output.customWidth = value; }, 0.01, 1000);
const customHeight = numberModel(() => output.customHeight, (value) => { output.customHeight = value; }, 0.01, 1000);
const quality = numberModel(() => Math.round(output.quality * 100), (value) => { output.quality = value / 100; }, 50, 100);

/** Either way the vertical margin starts from the horizontal one, so unlinking changes nothing until it is moved. */
function toggleLinked() {
  output.marginY = output.marginX;
  output.marginsLinked = !output.marginsLinked;
}

/** The page's own proportions, as found in Crop, shown beside Auto. */
const autoLabel = computed(() => {
  if (pageRatio.value === null) return 'Auto';
  const ratio = pageRatio.value;
  return `Auto (${ratio >= 1 ? `${ratio.toFixed(2)} : 1` : `1 : ${(1 / ratio).toFixed(2)}`})`;
});

const sizeLabel = (scale: number) => {
  const layout = layoutAtScale(scale);
  return layout ? `${Math.round(scale * 100)}% · ${layout.width} × ${layout.height}` : `${Math.round(scale * 100)}%`;
};
const capped = computed(() => !!exportLayout.value && Math.max(exportLayout.value.width, exportLayout.value.height) >= MAX_OUTPUT_SIDE);
const format = computed(() => FORMATS.find((each) => each.id === output.format)!);
</script>

<template>
  <section class="panel">
    <h2>Export</h2>
    <p>The canvas shows the image as it will be saved. It updates as you change the options.</p>

    <fieldset class="group">
      <legend>Proportions</legend>
      <label for="out-aspect">Width : height
        <select id="out-aspect" v-model="output.aspect">
          <option v-for="preset in ASPECT_PRESETS" :key="preset.id" :value="preset.id">{{ preset.id === 'auto' ? autoLabel : preset.label }}</option>
        </select>
      </label>
      <div v-if="output.aspect === 'custom'" class="pair">
        <label for="out-custom-w">Width<input id="out-custom-w" v-model="customWidth" type="number" min="0.01" step="any"></label>
        <label for="out-custom-h">Height<input id="out-custom-h" v-model="customHeight" type="number" min="0.01" step="any"></label>
      </div>
      <p class="help">Auto works the page's proportions out from its perspective. Presets turn to match the page.</p>
    </fieldset>

    <fieldset class="group">
      <legend>Margin</legend>
      <div class="option-head">
        <span>{{ output.marginsLinked ? 'All sides' : 'Left and right' }}</span>
        <button class="link-toggle" :class="{ on: output.marginsLinked }" :aria-pressed="output.marginsLinked"
                data-testid="link-margins" @click="toggleLinked">
          {{ output.marginsLinked ? 'Linked' : 'Unlinked' }}
        </button>
      </div>
      <div class="slider">
        <input v-model.number="marginX" type="range" :min="MIN_MARGIN" :max="MAX_MARGIN" step="0.5" aria-label="Margin, left and right">
        <input v-model="marginX" type="number" :min="MIN_MARGIN" :max="MAX_MARGIN" step="0.5" aria-label="Margin (%)" data-testid="margin-x">
      </div>
      <template v-if="!output.marginsLinked">
        <div class="option-head"><span>Top and bottom</span></div>
        <div class="slider">
          <input v-model.number="marginY" type="range" :min="MIN_MARGIN" :max="MAX_MARGIN" step="0.5" aria-label="Margin, top and bottom">
          <input v-model="marginY" type="number" :min="MIN_MARGIN" :max="MAX_MARGIN" step="0.5" aria-label="Margin, top and bottom (%)" data-testid="margin-y">
        </div>
      </template>
      <p class="help">A share of the page's shorter side, so equal margins are equally wide. Below zero trims the page's edges.</p>
      <div class="option-head"><span id="margin-content-label">Margins show</span></div>
      <div class="segmented wide" role="group" aria-labelledby="margin-content-label">
        <button v-for="each in MARGIN_CONTENTS" :key="each.id" :class="{ on: output.marginContent === each.id }"
                :aria-pressed="output.marginContent === each.id" @click="output.marginContent = each.id">{{ each.label }}</button>
      </div>
      <div class="fill-row">
        <label class="check" for="out-fill"><input id="out-fill" v-model="output.fill" type="color" :disabled="output.transparent && output.format === 'png'"> Fill colour</label>
        <label v-if="output.format === 'png'" class="check" for="out-transparent"><input id="out-transparent" v-model="output.transparent" type="checkbox"> Transparent</label>
      </div>
    </fieldset>

    <fieldset class="group">
      <legend>File</legend>
      <div class="segmented wide" role="group" aria-label="Format">
        <button v-for="each in FORMATS" :key="each.id" :class="{ on: output.format === each.id }" :aria-pressed="output.format === each.id"
                @click="output.format = each.id">{{ each.label }}</button>
      </div>
      <template v-if="output.format === 'jpeg'">
        <div class="option-head"><span>Quality</span></div>
        <div class="slider">
          <input v-model.number="quality" type="range" min="50" max="100" step="1" aria-label="JPEG quality">
          <input v-model="quality" type="number" min="50" max="100" step="1" aria-label="JPEG quality (%)">
        </div>
      </template>
      <label for="out-scale">Size
        <select id="out-scale" v-model.number="output.scale" class="num">
          <option v-for="scale in SCALES" :key="scale" :value="scale">{{ sizeLabel(scale) }}</option>
        </select>
      </label>
      <p class="help">
        100% keeps the photo's own detail.<template v-if="capped"> Browsers limit images to {{ MAX_OUTPUT_SIDE }} pixels a side, so this one is made smaller.</template>
      </p>
    </fieldset>

    <button class="primary block" :disabled="!exportLayout || !!ui.busy || !canSave" data-testid="download" @click="downloadOutput">
      Download {{ format.label }}
    </button>
    <p v-if="!canSave" class="help after-button">Downloads aren't available in this viewer.</p>
  </section>
</template>
