
import type { FabricRecord } from './catalogue';

export type FabricImage = {
  src: string;
  kind: string;
  mode: 'photograph' | 'digital' | 'reference';
};

export function resolveFabricImages(
  fabric: FabricRecord,
  variantId: string,
  includeGallery = false
): FabricImage[] {

  const variant = fabric.colors.find(
    v => v.id === variantId && v.active !== false
  );

  if (!variant) return [];

  // Actual fabric photographs, in priority order
  const actual = [
    variant.mainImage,
    variant.drapedImage,
    variant.textureImage,
    ...(variant.images || []),
    variant.swatchImage,
  ].filter((src): src is string => Boolean(src));

  // Digital fabric previews
  const digital = [
    variant.digitalPreviewImage,
    ...(variant.digitalPreviewImages || []),
    ...(includeGallery ? [variant.digitalSwatchImage] : []),
  ].filter((src): src is string => Boolean(src));

  const photos: FabricImage[] = [...new Set(actual)].map(
    src => ({
      src,
      kind: 'Selected shade photograph',
      mode: 'photograph',
    })
  );
  const cover = fabric.productImageFirst ? fabric.images[0] : undefined;

  // Use digital preview when actual photographs are unavailable
  if (includeGallery || !photos.length) {
    photos.push(
      ...[...new Set(digital)].map(
        (src, index): FabricImage => ({
          src,
          kind:
            index === 0
              ? 'Digital color preview'
              : 'Digital texture close-up',
          mode: 'digital',
        })
      )
    );
  }

  // Fallback to the main fabric image
  if (includeGallery || !photos.length) {
    photos.push(
      ...fabric.images.map(
        (src): FabricImage => ({
          src,
          kind: includeGallery
            ? 'Fabric reference photograph'
            : 'Fabric reference; selected shade photograph unavailable',
          mode: 'reference',
        })
      )
    );
  }

  // Remove duplicate images
  const seen = new Set<string>();

  if (cover) {
    photos.unshift(photos.find(photo => photo.src === cover) ?? { src: cover, kind: 'Product photograph', mode: 'reference' });
  }
  const uniquePhotos = photos.filter(({ src }) => {
    if (seen.has(src)) return false;

    seen.add(src);
    return true;
  });

  // Return the complete gallery only when explicitly requested
  if (includeGallery) {
    return uniquePhotos;
  }

  // Display only one primary image on the Fabric Details page
  return uniquePhotos.slice(0, 1);
}

// Preserve colour shade thumbnails
export function variantSwatch(
  fabric: FabricRecord,
  id: string
) {
  const variant = fabric.colors.find(v => v.id === id);

  return variant?.swatchImage || variant?.digitalSwatchImage;
}
