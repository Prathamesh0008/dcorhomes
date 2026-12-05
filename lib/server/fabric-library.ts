
import 'server-only';

type LibraryImage = {
  name: string;
  path: string;
  original: string;
};

type FabricLibrary = Record<
  'Curtains' | 'Sheer',
  LibraryImage[]
>;

export const fabricLibrary: FabricLibrary =
  JSON.parse(process.env.DCORHOME_FABRIC_LIBRARY || '{"Curtains":[],"Sheer":[]}');

const libraryPaths = new Map(
  Object.values(fabricLibrary).flatMap(images =>
    images.flatMap(image => [
      [image.path, image.path],
      [image.original, image.path],
    ] as const)
  )
);

export function knownFabricLibraryImage(
  path: string
) {
  return /^\/images\/(?:curtains1|sheer|fabric-library)\//.test(path)
    ? libraryPaths.has(path)
    : undefined;
}

export function fabricLibraryImageIdentity(
  path: string
) {
  return libraryPaths.get(path) ?? path;
}
