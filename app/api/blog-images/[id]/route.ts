import { blogImage } from '@/lib/server/blogs';
import { privateHeaders } from '@/lib/server/http';

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const image = await blogImage((await params).id);
  if (!image) return new Response(null, { status: 404, headers: privateHeaders });
  return new Response(new Uint8Array(image.value()), { headers: { ...privateHeaders, 'Content-Type': 'image/webp' } });
}
