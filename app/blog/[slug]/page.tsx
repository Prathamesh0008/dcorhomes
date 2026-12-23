import { notFound } from 'next/navigation';
import { publishedBlog } from '@/lib/server/blogs';
import { BlogArticle, blogMetadata } from '@/components/editorial/BlogArticle';

export const dynamic = 'force-dynamic';
type Context = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Context) {
  return blogMetadata((await params).slug);
}

export default async function Page({ params }: Context) {
  const post = await publishedBlog((await params).slug);
  if (!post || post.id.includes(':')) notFound();
  return <BlogArticle post={post}/>;
}
