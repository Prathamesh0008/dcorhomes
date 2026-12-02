import { NextRequest, NextResponse } from 'next/server';
import { catalogueFailure, curtainDraftImage, listCurtainDesigns, publicCurtainConfiguration, publicCurtainGalleryImage } from '@/lib/server/design-catalogue';
import { HttpError, privateHeaders } from '@/lib/server/http';
import { mongoConfigured } from '@/lib/server/mongodb';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  try {
    const params = request.nextUrl.searchParams;
    const id = params.get('id');
    if (!mongoConfigured()) {
      if (id !== null) throw new HttpError(404, 'Curtain design not found.');
      return NextResponse.json([], { headers: privateHeaders });
    }
    if (id === null) return NextResponse.json(await listCurtainDesigns(), { headers: privateHeaders });
    const gallery = params.get('gallery');
    if (gallery !== null) {
      if (!/^\d+$/.test(gallery)) throw new HttpError(404, 'Design preview unavailable.');
      const asset = await publicCurtainGalleryImage(id, Number(gallery));
      return new NextResponse(new Uint8Array(asset.bytes.value()), { headers: { ...privateHeaders, 'Content-Type': asset.contentType } });
    }
    const image = params.get('image');
    if (image !== null) {
      const bytes = await curtainDraftImage(id, image === 'thumbnail');
      return new NextResponse(bytes, { headers: { ...privateHeaders, 'Content-Type': 'image/jpeg' } });
    }
    return NextResponse.json(await publicCurtainConfiguration(id), { headers: privateHeaders });
  } catch (error) { return catalogueFailure(error); }
}
