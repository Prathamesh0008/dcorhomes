// All silhouettes use the original 1448 × 1086 photo coordinates. They are
// applied once, over both fabrics, before the finished frame is scaled.
const furniture = [
  // Planter, the small vase on the mantel and the trunk below the canopy.
  'M 98 537 L 104 540 L 107 557 H 115 Q 122 556 121 569 L 125 569 Q 153 559 214 563 C 214 570 250 601 213 642 L 98 659 Z',
  'M 151 501 L 157 501 L 162 520 L 165 507 L 164 501 L 171 501 L 165 522 L 172 557 L 187 530 L 187 501 H 189 L 190 517 L 198 501 H 201 Q 183 556 177 565 H 164 Z',
  // Sofa back, loose cushions, chaise and arm.
  'M 545 650 L 546 604 Q 545 593 564 590 L 594 587 L 715 584 L 715 556 Q 716 551 741 550 Q 738 525 742 519 Q 781 528 833 523 L 882 517 L 887 524 L 891 515 Q 947 528 1007 512 L 1010 515 L 1013 513 Q 1041 525 1066 521 L 1071 523 L 1074 521 Q 1099 532 1124 528 L 1130 532 Q 1132 525 1153 536 Q 1178 547 1232 541 L 1246 549 L 1239 576 L 1274 580 L 1303 585 L 1312 592 L 1315 636 L 1300 650 Z',
  // Dining table, chair and pendant light.
  'M 1252 512 L 1276 508 L 1317 506 L 1343 510 L 1402 510 L 1394 499 L 1448 497 V 600 H 1287 V 563 L 1278 528 L 1275 582 H 1266 L 1270 521 L 1252 519 Z',
  'M 1433 185 H 1435 V 328 L 1448 335 V 337 L 1435 330 V 357 L 1448 356 V 364 L 1365 372 L 1370 363 L 1376 362 L 1433 328 Z M 1433 330 L 1380 362 L 1433 357 Z',
];

const clamp = (value: number) => Math.max(0, Math.min(1, value));

export function restoreLakesideForeground(
  context: CanvasRenderingContext2D, room: HTMLImageElement, dressed: HTMLImageElement | null,
) {
  for (const outline of furniture) {
    context.save();
    context.clip(new Path2D(outline), 'evenodd');
    context.drawImage(room, 0, 0);
    context.restore();
  }

  // The olive leaves are warm and dark against blue sky. Resolve the tiny
  // gaps individually instead of cutting out a solid polygon around the tree.
  const patch = document.createElement('canvas');
  patch.width = 264;
  patch.height = 270;
  const source = patch.getContext('2d', { willReadFrequently: true })!;
  function foliage(left: number, top: number, width: number, height: number, tree = false) {
    source.drawImage(room, -left, -top);
    const layer = source.getImageData(0, 0, width, height);
    const data = layer.data;
    // At the window mullions the sky key is unreliable. The registered
    // dressed photo separates the same branches from the warm linen.
    if (tree && dressed) source.drawImage(dressed, -left, -top);
    const backing = tree && dressed ? source.getImageData(0, 0, width, height).data : null;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = 4 * (y * width + x);
        const px = x + left, py = y + top;
        let alpha = clamp((150 - data[i+2]) / 82);
        if (backing) {
          const frame = px < 119 || (px >= 311 && px <= 327);
          if (frame) {
            const green = backing[i+1] - backing[i];
            alpha = clamp((green + 25) / 10) * clamp((124 - backing[i+2]) / 60);
            if (px < 119 && (py < 286 || py > 453)) alpha = 0;
            if (px >= 311 && (py < 318 || py > 436)) alpha = 0;
            for (let c = 0; c < 3; c++) data[i+c] = backing[i+c];
          } else {
            alpha *= clamp((data[i+1] - data[i+2] + 12) / 24);
          }
          if (py > 480 && (px < 141 || px > 211)) alpha = 0;
          if (py > 473 && px < 220) alpha *= clamp((94 - data[i+1]) / 36);
        }
        data[i+3] = Math.round(255 * alpha);
      }
    }
    source.clearRect(0, 0, patch.width, patch.height);
    source.putImageData(layer, 0, 0);
    context.drawImage(patch, left, top);
  }
  if (dressed) foliage(101, 238, 264, 270, true);
  foliage(618, 569, 98, 37);
  foliage(1371, 467, 77, 33);
}
