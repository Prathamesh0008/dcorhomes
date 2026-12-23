import { clamp } from './sampling';

// Bounds locate fine details on the registered 640 × 480 previews. They limit
// sampling, not visibility: each pixel gets its own continuous foreground weight.
type Detail = [left: number, top: number, right: number, bottom: number,
  matte: (r: number, g: number, b: number) => number];

const leaves = (r: number, g: number, b: number) => clamp((2 * g - r - b - 4) / 14);
const dark = (_r: number, g: number, b: number) => clamp((185 - g) / 60) * clamp((172 - b) / 68);
const redCloth = (r: number, g: number, b: number) =>
  Math.max(clamp((g - 32) / 42), clamp((g - r * .48) / 15), clamp((b - 35) / 50));

const panels: Record<string, Detail[]> = {
  'hero-02': [
    [0, 52, 110, 235, (r,g,b) => Math.max(leaves(r,g,b), clamp((38-r+g)/14) * clamp((155-g)/60))],
    [334, 206, 361, 243, (r,g,b) => Math.max(leaves(r,g,b), clamp((93-g)/55), clamp((b-115)/40))],
  ],
  'hero-03': [[25,194,80,299,leaves], [511,246,545,300,leaves]],
  'hero-05': [
    [245,66,345,206, (r,g,b) => Math.max(leaves(r,g,b),clamp((21-r+g)/10),clamp((g-119)/36))],
    [246,204,270,250, (r,g,b) => Math.max(leaves(r,g,b),clamp((g-102)/40))],
  ],
  'hero-06': [[155,117,277,235, (r,g,b) => Math.max(leaves(r,g,b),clamp((26-r+g)/14))],
    [265,237,324,267,leaves]],
  'hero-07': [
    // Keep glass reflections and brass fittings while tinting the cloth seen through them.
    [13,0,161,131, (_r,g,b) => Math.max(clamp((g-43)/32),clamp((b-28)/26))],
    [27,158,185,255, (r,g,b) => Math.max(leaves(r,g,b),clamp((g-r*.57)/12))],
    [483,117,515,193, (r,g,b) => Math.max(leaves(r,g,b),clamp((g-r*.55)/14))],
  ],
  'hero-08': [[347,161,401,272, (r,g,b) => clamp((50-b)/26) * clamp((55-g)/30)],
    [451,219,480,256, (r,g,b) => clamp((49-g)/25)]],
  'hero-10': [[12,165,59,248,redCloth],[66,211,107,238,redCloth],[382,108,468,247,redCloth]],
};

const windows: Record<string, Detail[]> = {
  'hero-03': [[543,246,559,301,dark]],
  'hero-04': [[85,123,124,194,dark],[309,226,444,310,dark]],
  'hero-05': [[408,275,470,322,dark]],
  'hero-06': [[182,116,219,235,dark],[319,236,371,306,dark]],
  'hero-07': [[529,115,594,228,dark]],
  'hero-08': [[333,164,354,269,dark]],
  'hero-10': [[465,109,489,218,dark],[471,214,504,241,dark]],
};

export function hasWindowDetails(id: string) {
  return Boolean(windows[id]);
}

export function photoDetails(id: string, layer: 'main' | 'sheer', pixels: Uint8ClampedArray, width: number, height: number) {
  const regions = (layer === 'main' ? panels : windows)[id];
  if (!regions) return;
  const weights = new Uint8ClampedArray(width * height);
  for (const [left,top,right,bottom,matte] of regions) {
    const x0 = Math.round(left * width / 640), x1 = Math.round(right * width / 640);
    const y0 = Math.round(top * height / 480), y1 = Math.round(bottom * height / 480);
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const p = y * width + x, i = p * 4;
        weights[p] = Math.max(weights[p], 255 * matte(pixels[i], pixels[i+1], pixels[i+2]));
      }
    }
  }
  return weights;
}
