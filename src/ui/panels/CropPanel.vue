<script setup lang="ts">
import { computed } from 'vue';
import { isStraight } from '../../domain/curves';
import { EDGE_KEYS } from '../../domain/types';
import { setCurved, straightenEdges } from '../../state/crop';
import { cropError, estimate, pageRatio } from '../../state/photo';
import { session } from '../../state/session';
import { settings } from '../../state/settings';
import PagePicture from '../components/PagePicture.vue';
import { cropPreview } from '../composables/preview';
import NextStep from './NextStep.vue';

const curved = computed({ get: () => session.curved, set: setCurved });
const allStraight = computed(() => EDGE_KEYS.every((edge) => isStraight(session.bends[edge])));

/** The page's proportions as "1 : 1.414", shorter side first. */
const proportions = computed(() => {
  if (pageRatio.value === null) return '';
  const ratio = pageRatio.value;
  const long = ratio >= 1 ? ratio : 1 / ratio;
  return `${ratio >= 1 ? 'Landscape' : 'Portrait'}, 1 : ${long.toFixed(3)}`;
});
</script>

<template>
  <section class="panel">
    <h2>Crop</h2>
    <p>Drag the four corner handles onto the corners of the page. The page is straightened as if photographed square on.</p>

    <p v-if="cropError" class="callout error" role="alert"><b>The corners can't be used yet</b>{{ cropError }}</p>
    <template v-else>
      <div class="thumb" data-testid="crop-preview">
        <PagePicture :picture="cropPreview" label="The page, straightened" />
      </div>
      <dl class="facts">
        <dt>Page proportions</dt>
        <dd class="num" data-testid="page-proportions">{{ proportions }}</dd>
      </dl>
      <p v-if="estimate?.focalSource === 'assumed'" class="help">
        The photo is nearly square on, so its proportions assume a typical phone lens. If they look wrong, set them in Export.
      </p>
    </template>

    <fieldset class="group">
      <legend>Curled page</legend>
      <label class="check" for="crop-curved"><input id="crop-curved" v-model="curved" type="checkbox"> Curved edges</label>
      <p class="help">For a page that bows, like one in an open book: drag the two purple handles on each edge onto the page's edge, and the page is flattened between them.</p>
      <button v-if="session.curved" class="small" :disabled="allStraight" @click="straightenEdges">Straighten all edges</button>
    </fieldset>

    <label class="check" for="crop-grid"><input id="crop-grid" v-model="settings.showGrid" type="checkbox"> Show grid</label>
    <p class="help">Lines across the page show how it will be straightened.</p>

    <NextStep />
  </section>
</template>
