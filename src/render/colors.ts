// Colours of what is drawn over the photo. They stay the same in light and dark themes:
// they sit on the photo, whose colours the theme doesn't change.

export const CROP_COLORS = {
  edge: '#0b7285',
  /** The grid across the page that shows how it will be straightened. */
  grid: 'rgba(11,114,133,0.55)',
  active: '#e8590c',
  bend: '#7048e8',
  halo: 'rgba(255,255,255,0.85)',
  /** Shades the photo outside the page in the output preview's margins. */
  pageOutline: 'rgba(11,114,133,0.8)',
} as const;

export const MONO_FONT = 'IBM Plex Mono, ui-monospace, monospace';
