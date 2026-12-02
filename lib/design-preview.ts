import type { FabricRecord } from './curtains/catalogue';
import { scenes } from './manual-visualizer/manifest';
import type { VisualizerDesign } from './manual-visualizer/model';
import { renderCapability } from './manual-visualizer/types';

export async function previewData(design: VisualizerDesign | undefined, records: FabricRecord[], original?: Blob) {
  const scene = scenes.find(item => item.id === design?.sceneId);
  const capability = renderCapability(scene);
  let canvas: HTMLCanvasElement;
  if (design && capability.download) {
    const { composeDesign } = await import('./manual-visualizer/renderer');
    canvas = await composeDesign(design, records, 1800);
  } else {
    const src = original ? URL.createObjectURL(original) : scene?.base;
    if (!src) throw Error('This saved design has no room preview.');
    try {
      const image = new Image();
      image.src = src;
      await image.decode();
      const scale = Math.min(1, 1800 / Math.max(image.naturalWidth, image.naturalHeight));
      canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
    } finally {
      if (original) URL.revokeObjectURL(src);
    }
  }
  try { return canvas.toDataURL('image/jpeg', 0.92).split(',')[1]; }
  finally { canvas.width = 0; }
}
