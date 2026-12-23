import { NextRequest, NextResponse } from 'next/server';
import sharp from 'sharp';
import { maxUpload } from '@/lib/blog';
import { requireMemberAdmin } from '@/lib/server/members';
import { failure, HttpError, mutation, privateHeaders } from '@/lib/server/http';
import { blogImage, stageImage } from '@/lib/server/blogs';

export async function GET(request: NextRequest) {
  try {
    const admin = await requireMemberAdmin();
    const image = await blogImage(request.nextUrl.searchParams.get('id') || '', admin.id);
    if (!image) throw new HttpError(404, 'Image not found.');
    return new Response(new Uint8Array(image.value()), { headers: { ...privateHeaders, 'Content-Type': 'image/webp' } });
  } catch (error) { return failure(error); }
}

export async function POST(request: NextRequest) {
  try {
    const admin = await requireMemberAdmin();
    if (!process.env.SITE_URL) throw new HttpError(503, 'Site URL not configured.');
    mutation(request, maxUpload, new URL(process.env.SITE_URL).origin);
    const type = request.headers.get('content-type');
    const reader = request.body?.getReader();
    if (!reader || !type || !['image/jpeg','image/png','image/webp'].includes(type))
      throw new HttpError(400, 'Choose a JPEG, PNG or WebP image.');
    const parts: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.length;
      if (size > maxUpload) {
        await reader.cancel();
        throw new HttpError(413, 'Choose an image up to 4 MB.');
      }
      parts.push(chunk.value);
    }
    let bytes: Buffer;
    try {
      const image = sharp(Buffer.concat(parts), { limitInputPixels: 32000000 });
      const metadata = await image.metadata();
      if ('image/' + metadata.format !== type || (metadata.pages || 1) > 1) throw Error();
      bytes = await image.rotate().resize(1920, 1920, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 85 }).toBuffer();
    } catch { throw new HttpError(400, 'Invalid image. Use a still image up to 32 megapixels.'); }
    return NextResponse.json({ src: await stageImage(admin.id, bytes) }, { headers: privateHeaders });
  } catch (error) { return failure(error); }
}
