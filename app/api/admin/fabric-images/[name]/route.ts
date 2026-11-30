import { NextRequest, NextResponse } from 'next/server';
import { fabricImageChunkSize } from '@/lib/fabric-images';
import { savedFabricImage, stageFabricImage } from '@/lib/server/fabric-draft-images';
import { failure, privateHeaders } from '@/lib/server/http';
import { requireMemberAdmin } from '@/lib/server/members';

export const runtime = 'nodejs';
type Context = { params: Promise<{ name: string }> };

export async function PUT(request: NextRequest, { params }: Context) {
  try {
    const actor = await requireMemberAdmin();
    await stageFabricImage(request, (await params).name, actor.id);
    return new NextResponse(null, { status: 204, headers: privateHeaders });
  } catch (error) { return failure(error); }
}

export async function GET(request: NextRequest, { params }: Context) {
  try {
    await requireMemberAdmin();
    const image = await savedFabricImage((await params).name);
    const bytes = image.bytes.value();
    let offset = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        const next = Math.min(offset + fabricImageChunkSize, bytes.length);
        controller.enqueue(new Uint8Array(bytes.subarray(offset, next)));
        offset = next;
        if (offset === bytes.length) controller.close();
      },
    });
    return new NextResponse(stream, { headers: {
      ...privateHeaders,
      'Content-Type': image.contentType,
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Content-Disposition': `${request.nextUrl.searchParams.has('download') ? 'attachment' : 'inline'}; filename="${image._id}"`,
    } });
  } catch (error) { return failure(error); }
}
