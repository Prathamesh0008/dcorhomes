import { NextRequest, NextResponse } from 'next/server';
import { requireMemberAdmin, memberJson } from '@/lib/server/members';
import { failure, privateHeaders } from '@/lib/server/http';
import { adminBlogs, writeBlog } from '@/lib/server/blogs';

export async function GET() {
  try {
    await requireMemberAdmin();
    return NextResponse.json(await adminBlogs(), { headers: privateHeaders });
  } catch (error) { return failure(error); }
}

async function mutate(request: NextRequest) {
  try {
    const admin = await requireMemberAdmin();
    const input = await memberJson(request, 512 * 1024);
    const post = await writeBlog(input, admin.id, request.method === 'DELETE');
    return NextResponse.json({ post }, { headers: privateHeaders });
  } catch (error) { return failure(error); }
}

export { mutate as POST, mutate as DELETE };
