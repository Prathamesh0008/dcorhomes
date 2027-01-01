import type { ConstructionAssets } from './manifest';
import { clamp, linear, mirroredCoordinate, srgb, textileLuminance } from './sampling';

// Sunlit bedroom (hero-02) full-window geometry in the 600 × 450 hero-mask space.
// Aligned directly to public/images/hero/hero-02-before.webp and hero-02-after.webp:
// - Spans the complete window casing from left (x=11) to right (x=282).
// - Top follows the ceiling track (y=0 up to x=222, sloping down-right at 0.252).
// - Bottom follows the hardwood floor baseboard (y=323.5 - 0.106 * x).
export const SUNLIT_BEDROOM_LEFT_X = 11;
export const SUNLIT_BEDROOM_RIGHT_X = 282;
export const sunlitBedroomTopY = (x: number) => (x <= 222 ? 0 : (x - 222) * 0.252);
export const sunlitBedroomBottomY = (x: number) => 323.5 - 0.106 * x;

export const sunlitBedroomOpening: [number, number][] = [
  [SUNLIT_BEDROOM_LEFT_X, 0],
  [222, 0],
  [SUNLIT_BEDROOM_RIGHT_X, sunlitBedroomTopY(SUNLIT_BEDROOM_RIGHT_X)],
  [SUNLIT_BEDROOM_RIGHT_X, sunlitBedroomBottomY(SUNLIT_BEDROOM_RIGHT_X)],
  [SUNLIT_BEDROOM_LEFT_X, sunlitBedroomBottomY(SUNLIT_BEDROOM_LEFT_X)],
];

// Foreground silhouettes keeping the bed, knit throw, bench and left vase
// crisply in front of the sheer (600 × 450 reference coordinates).
export const sunlitBedroomForeground = [
  'M 173 345 L 178 318 L 183 302 L 188 300 L 202 286 Q 211 268 228 258 Q 236 252 268 247 L 288 244 V 345 Z',
  'M 0 255.5 H 7.5 Q 10.5 260 6.5 265 Q 15 276 16.5 292 Q 16.5 314 11 334 L 8 345 H 0 Z',
];

const linearChannel = Array.from({ length: 256 }, (_, channel) => linear(channel));
const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

// Olive tree foliage matte in hero-02-before.webp (matches photo-details.ts).
const leavesMatte = (r: number, g: number, b: number) =>
  Math.max(clamp((2 * g - r - b - 4) / 14), clamp((38 - r + g) / 14) * clamp((155 - g) / 60));

function checkAbort(signal?: AbortSignal) {
  if (signal?.aborted) throw new DOMException('Preview superseded', 'AbortError');
}

function readImage(
  image: HTMLImageElement,
  width: number,
  height: number,
  crop?: ConstructionAssets['foldCrop'],
) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw Error('The curtain preview is unavailable in this browser.');
  if (crop) {
    context.drawImage(image, crop.x, crop.y, crop.width, crop.height, 0, 0, width, height);
  } else {
    context.drawImage(image, 0, 0, width, height);
  }
  const data = context.getImageData(0, 0, width, height).data;
  canvas.width = 0;
  return data;
}

function blurredBackground(
  roomData: Uint8ClampedArray,
  width: number,
  height: number,
  xStart: number,
  xEnd: number,
  yMax: number,
  radius: number,
) {
  const tmp = new Float32Array(width * yMax * 3);
  const out = new Float32Array(width * yMax * 3);
  const wSpan = xEnd - xStart;

  for (let y = 0; y < yMax; y++) {
    let sr = 0;
    let sg = 0;
    let sb = 0;
    let count = 0;
    for (let dx = -radius; dx <= radius; dx++) {
      const sx = Math.min(width - 1, Math.max(0, xStart + dx));
      const i = (y * width + sx) * 4;
      sr += linearChannel[roomData[i]];
      sg += linearChannel[roomData[i + 1]];
      sb += linearChannel[roomData[i + 2]];
      count++;
    }
    for (let xi = 0; xi < wSpan; xi++) {
      const px = xStart + xi;
      const oi = (y * width + px) * 3;
      tmp[oi] = sr / count;
      tmp[oi + 1] = sg / count;
      tmp[oi + 2] = sb / count;
      const rem = Math.min(width - 1, Math.max(0, px - radius));
      const add = Math.min(width - 1, Math.max(0, px + radius + 1));
      const ri = (y * width + rem) * 4;
      const ai = (y * width + add) * 4;
      sr += linearChannel[roomData[ai]] - linearChannel[roomData[ri]];
      sg += linearChannel[roomData[ai + 1]] - linearChannel[roomData[ri + 1]];
      sb += linearChannel[roomData[ai + 2]] - linearChannel[roomData[ri + 2]];
    }
  }

  for (let xi = 0; xi < wSpan; xi++) {
    const px = xStart + xi;
    let sr = 0;
    let sg = 0;
    let sb = 0;
    let count = 0;
    for (let dy = -radius; dy <= radius; dy++) {
      const sy = Math.min(yMax - 1, Math.max(0, dy));
      const i = (sy * width + px) * 3;
      sr += tmp[i];
      sg += tmp[i + 1];
      sb += tmp[i + 2];
      count++;
    }
    for (let y = 0; y < yMax; y++) {
      const oi = (y * width + px) * 3;
      out[oi] = sr / count;
      out[oi + 1] = sg / count;
      out[oi + 2] = sb / count;
      const rem = Math.min(yMax - 1, Math.max(0, y - radius));
      const add = Math.min(yMax - 1, Math.max(0, y + radius + 1));
      const ri = (rem * width + px) * 3;
      const ai = (add * width + px) * 3;
      sr += tmp[ai] - tmp[ri];
      sg += tmp[ai + 1] - tmp[ri + 1];
      sb += tmp[ai + 2] - tmp[ri + 2];
    }
  }

  return out;
}

export function renderSunlitBedroomSheer(options: {
  room: HTMLImageElement;
  foldImage: HTMLImageElement;
  foldCrop: ConstructionAssets['foldCrop'];
  textureImage: HTMLImageElement;
  patternImage: HTMLImageElement | null;
  hex: string;
  width: number;
  height: number;
  signal?: AbortSignal;
}) {
  const { room, foldImage, foldCrop, textureImage, patternImage, hex, width, height, signal } = options;
  checkAbort(signal);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw Error('The curtain preview is unavailable in this browser.');

  try {
    context.drawImage(room, 0, 0, width, height);
    const frame = context.getImageData(0, 0, width, height);
    const roomData = new Uint8ClampedArray(frame.data);
    const out = frame.data;

    const foldWidth = Math.min(foldCrop.width, 838);
    const foldHeight = Math.min(foldCrop.height, 778);
    const foldRgba = readImage(foldImage, foldWidth, foldHeight, foldCrop);
    const foldLuma = new Float32Array(foldWidth * foldHeight);
    for (let i = 0; i < foldWidth * foldHeight; i++) foldLuma[i] = foldRgba[i * 4] / 255;

    let bodySum = 0;
    let bodyCount = 0;
    for (let y = Math.floor(foldHeight * 0.2); y < Math.floor(foldHeight * 0.8); y += 8) {
      for (let x = 0; x < foldWidth; x += 4) {
        bodySum += foldLuma[y * foldWidth + x];
        bodyCount++;
      }
    }
    const bodyMean = bodyCount ? bodySum / bodyCount : 0.867;

    const sampleFold = (u: number, v: number) => {
      const fx = clamp(u) * (foldWidth - 1);
      const fy = clamp(v) * (foldHeight - 1);
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      const x1 = Math.min(foldWidth - 1, x0 + 1);
      const y1 = Math.min(foldHeight - 1, y0 + 1);
      const ax = fx - x0;
      const ay = fy - y0;
      const top = foldLuma[y0 * foldWidth + x0] * (1 - ax) + foldLuma[y0 * foldWidth + x1] * ax;
      const bottom = foldLuma[y1 * foldWidth + x0] * (1 - ax) + foldLuma[y1 * foldWidth + x1] * ax;
      return top * (1 - ay) + bottom * ay;
    };

    const detail = textileLuminance(readImage(textureImage, 256, 256), 256);
    const pattern = patternImage ? readImage(patternImage, 256, 256) : null;
    checkAbort(signal);

    const rgb = [1, 3, 5].map(i => linear(parseInt(hex.slice(i, i + 2), 16)));
    const maxChannel = Math.max(...rgb);
    const minChannel = Math.min(...rgb);
    const saturation = maxChannel > 0 ? (maxChannel - minChannel) / maxChannel : 0;
    const warmMix = 1 - clamp(saturation * 3.0);
    const fabricRgb = [
      clamp(rgb[0] * (1 + 0.025 * warmMix)),
      clamp(rgb[1] * (1 + 0.004 * warmMix)),
      clamp(rgb[2] * (1 - 0.05 * warmMix)),
    ];

    const scale = width / 600;
    const xStart = Math.max(0, Math.floor(SUNLIT_BEDROOM_LEFT_X * scale));
    const xEnd = Math.min(width, Math.ceil(SUNLIT_BEDROOM_RIGHT_X * scale));
    const yMaxAll = Math.min(height, Math.ceil(sunlitBedroomBottomY(SUNLIT_BEDROOM_LEFT_X) * scale) + 2);
    const blurRadius = Math.max(1, Math.round(1.6 * scale));
    const softBg = blurredBackground(roomData, width, height, xStart, xEnd, yMaxAll, blurRadius);
    checkAbort(signal);

    const k = 0.32;
    const persp = (t: number) => Math.log(1 + k * t) / Math.log(1 + k);
    const repeat = Math.max(18, (175 * width) / 1280);
    const du = 1 / foldWidth;

    for (let xi = 0; xi < xEnd - xStart; xi++) {
      if ((xi & 31) === 0) checkAbort(signal);
      const px = xStart + xi;
      const x600 = px / scale;
      const t = clamp((x600 - SUNLIT_BEDROOM_LEFT_X) / (SUNLIT_BEDROOM_RIGHT_X - SUNLIT_BEDROOM_LEFT_X));
      const uPersp = persp(t);
      const edgeX = smoothstep(0, 1.0, x600 - SUNLIT_BEDROOM_LEFT_X) * smoothstep(0, 1.0, SUNLIT_BEDROOM_RIGHT_X - x600);
      if (edgeX <= 0) continue;

      const sideHem = Math.max(
        smoothstep(2.6, 0.7, x600 - SUNLIT_BEDROOM_LEFT_X),
        smoothstep(2.6, 0.7, SUNLIT_BEDROOM_RIGHT_X - x600),
      );
      const fu = 0.05 + uPersp * 0.7;
      const texScaleX = 1 + 0.2 * t;
      const roomSunX = 1.03 - 0.11 * t;
      const ty600 = sunlitBedroomTopY(x600);
      const by600 = sunlitBedroomBottomY(x600);
      const span600 = Math.max(1, by600 - ty600);
      const yStart = Math.max(0, Math.floor(ty600 * scale));
      const yEnd = Math.min(height, Math.ceil(by600 * scale));

      for (let py = yStart; py < yEnd; py++) {
        const y600 = py / scale;
        const v = (y600 - ty600) / span600;
        if (v < 0 || v > 1) continue;

        const distFromTop = y600 - ty600;
        const distFromBot = by600 - y600;
        const edge = edgeX * smoothstep(0, 0.6, distFromTop) * smoothstep(0, 0.6, distFromBot);
        if (edge <= 0) continue;

        // Sample the real photographed fold map from below the outer top margin to above the scalloped edge.
        const fv = 0.03 + v * 0.87;
        const f = sampleFold(fu, fv);
        const fL = sampleFold(fu - du * 2, fv);
        const fR = sampleFold(fu + du * 2, fv);
        const slope = clamp((fR - fL) * 18, -1, 1);
        const fold = clamp(0.5 + (f - bodyMean) / 0.15);

        const hemBand = smoothstep(10.8, 9.0, distFromBot) * smoothstep(-0.2, 0.4, distFromBot);
        const hemStitch = smoothstep(1.2, 0.0, Math.abs(distFromBot - 9.9));
        const floorAO = smoothstep(4.2, 0.0, distFromBot) * 0.22;
        const headerZone = 1 - smoothstep(0, 14.0, distFromTop);
        const topShadow = (1 - smoothstep(0, 10.0, distFromTop)) * 0.16;
        const trackLine = x600 > 222 ? 1 - smoothstep(0, 2.0, distFromTop) : 0;

        const i = (py * width + px) * 4;
        const oi = (py * width + px) * 3;
        const br = linearChannel[roomData[i]];
        const bg = linearChannel[roomData[i + 1]];
        const bb = linearChannel[roomData[i + 2]];
        const sr = softBg[oi];
        const sg = softBg[oi + 1];
        const sb = softBg[oi + 2];
        const bgLum = clamp(0.2126 * sr + 0.7152 * sg + 0.0722 * sb);

        const tx = ((uPersp * (SUNLIT_BEDROOM_RIGHT_X - SUNLIT_BEDROOM_LEFT_X) * scale) / repeat) * 256 * texScaleX + slope * 14;
        const ty = ((v * span600 * scale) / repeat) * 256;
        const weave = 1 + (detail[mirroredCoordinate(ty) * 256 + mirroredCoordinate(tx)] - 1) * 0.32;
        const thread = pattern ? pattern[((Math.floor(ty) & 255) * 256 + (Math.floor(tx) & 255)) * 4 + 3] / 255 : 0;

        const baseAlpha = 0.56 - 0.18 * bgLum;
        const grazing = Math.abs(slope) * 0.09;
        const fabricAlpha = baseAlpha + 0.16 * fold + grazing + 0.16 * hemBand + 0.07 * headerZone + 0.12 * sideHem;
        const alpha = clamp((fabricAlpha * (1 - thread) + 0.85 * thread) * edge);

        const ambientLift = 0.58 + 0.46 * Math.pow(bgLum, 0.72);
        const lighting = clamp(
          (0.76 + 0.28 * fold + 0.06 * hemStitch) *
            (1 - topShadow) *
            (1 - floorAO) *
            roomSunX *
            weave *
            (1 - 0.18 * thread),
          0.32,
          1.24,
        );

        const blurMix = 0.38 * alpha;
        for (let c = 0; c < 3; c++) {
          const rawC = c === 0 ? br : c === 1 ? bg : bb;
          const blurC = c === 0 ? sr : c === 1 ? sg : sb;
          const behindC = rawC * (1 - blurMix) + blurC * blurMix;
          const fabricC = fabricRgb[c] * lighting * ambientLift;
          let color = behindC * (1 - alpha) + fabricC * alpha;
          if (trackLine > 0) color = color * (1 - 0.26 * trackLine) + linearChannel[224 - c * 10] * (0.26 * trackLine);
          out[i + c] = srgb(clamp(color));
        }
      }
    }

    // Restore olive tree foliage cleanly in front of the left side of the sheer.
    const ly0 = Math.round(48 * scale);
    const ly1 = Math.min(height, Math.round(260 * scale));
    const lx1 = Math.min(width, Math.round(112 * scale));
    for (let y = ly0; y < ly1; y++) {
      for (let x = 0; x < lx1; x++) {
        const i = (y * width + x) * 4;
        const weight = leavesMatte(roomData[i], roomData[i + 1], roomData[i + 2]);
        if (weight <= 0) continue;
        for (let c = 0; c < 3; c++) out[i + c] = Math.round(out[i + c] + (roomData[i + c] - out[i + c]) * weight);
      }
    }

    context.putImageData(frame, 0, 0);

    // Restore bed, knit throw, bench and left vase foreground silhouettes.
    context.save();
    context.scale(scale, scale);
    context.clip(new Path2D(sunlitBedroomForeground.join(' ')));
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.drawImage(room, 0, 0, width, height);
    context.restore();

    return canvas;
  } catch (error) {
    canvas.width = 0;
    throw error;
  }
}
