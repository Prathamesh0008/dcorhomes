import { NextResponse } from 'next/server';
import { fabricImageChunkSize } from '@/lib/fabric-images';
import { failure } from '@/lib/server/http';
import { publishedFabricImage } from '@/lib/server/published-fabrics';

export const runtime = 'nodejs';

export async function GET(_request: Request, { params }: { params: Promise<{ name: string }> }) {
  try {
    const image = await publishedFabricImage((await params).name);
    const bytes = image.bytes.value();
    let offset = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        const end = Math.min(offset + fabricImageChunkSize, bytes.length);
        controller.enqueue(new Uint8Array(bytes.subarray(offset, end)));
        offset = end;
        if (offset === bytes.length) controller.close();
      },
    });
    return new NextResponse(stream, { headers: {
      'Cache-Control': 'no-store',
      'Content-Type': image.contentType,
      'X-Content-Type-Options': 'nosniff',
    } });
  } catch (error) {
    return failure(error);
  }
}
