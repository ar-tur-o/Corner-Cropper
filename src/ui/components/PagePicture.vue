<script setup lang="ts">
// A straightened picture of the page (from preview.ts), copied onto a canvas of its own and
// shown at its size in CSS pixels.
import { onMounted, ref, watch } from 'vue';
import type { Rendered } from '../composables/preview';

const props = defineProps<{ picture: Rendered | null; label: string }>();
const canvas = ref<HTMLCanvasElement | null>(null);

function draw() {
  const target = canvas.value;
  const source = props.picture?.canvas;
  if (!target || !source) return;
  target.width = source.width;
  target.height = source.height;
  target.style.width = `${source.width / devicePixelRatio}px`;
  target.getContext('2d')!.drawImage(source, 0, 0);
}

onMounted(draw);
watch(() => props.picture, draw);
</script>

<template>
  <canvas v-show="picture" ref="canvas" role="img" :aria-label="label" />
</template>
