import { Fragment, type ReactNode } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import JsonLd from '@/components/seo/JsonLd';
import { blogPath, type Blog } from '@/lib/blog';
import { canonicalUrl, pageMetadata } from '@/lib/seo';
import { publishedBlog } from '@/lib/server/blogs';

export async function blogMetadata(slug: string) {
  const post = await publishedBlog(slug);
  if (!post) notFound();
  return pageMetadata(post.seoTitle || post.title, post.metaDescription || post.description, blogPath(post), {
    type: 'article', image: post.cover, imageAlt: post.title, override: {},
  });
}

export function BlogBody({ post, children }: { post: Blog; children?: ReactNode }) {
  return <>{post.blocks.map((block, index) => {
    if (block.type === 'original') return <Fragment key={index}>{children}</Fragment>;
    return <div key={index} className="mx-auto my-6 max-w-[760px] break-words text-[17px] leading-[1.85] text-[#50443a]">
      {block.type === 'heading' ? <h2 className="text-2xl font-semibold leading-tight text-[#302119] md:text-3xl">{block.text}</h2> :
       block.type === 'image' ? <img src={block.src} alt={block.alt} loading="lazy" className="mx-auto h-auto max-w-full rounded-xl"/> :
       block.type === 'list' ? <ul className="list-disc space-y-2 pl-6">{block.text.split('\n').filter(line => line.trim()).map((line, i) => <li key={i}>{line}</li>)}</ul> :
       <p className="whitespace-pre-line">{block.text}</p>}
    </div>;
  })}</>;
}

export function BlogCover({ cover, title }: { cover: string; title: string }) {
  return (
    <div className="mx-auto mb-10 aspect-video w-full max-w-[820px] overflow-hidden rounded-2xl bg-[#f5f0e9]">
      <img src={cover} alt={title} className="block h-full w-full object-contain object-center" />
    </div>
  );
}

export function BlogArticle({ post, children, footer }: { post: Blog; children?: ReactNode; footer?: ReactNode }) {
  return <article className="mx-auto w-[90%] max-w-[1152px] break-words py-10 text-[#302119] md:py-16">
    <JsonLd data={{
      '@context': 'https://schema.org', '@type': 'Article', headline: post.title,
      description: post.description, image: canonicalUrl(post.cover), mainEntityOfPage: canonicalUrl(blogPath(post)),
      author: { '@type': 'Person', name: post.author }, articleSection: post.category,
      datePublished: post.publishedAt, dateModified: post.updatedAt,
    }}/>
    <div className="mx-auto max-w-[820px]">
      <Link href="/blog" className="text-sm font-medium hover:underline">← Back to the blog</Link>
      <p className="mt-9 text-xs font-semibold uppercase tracking-widest text-[#73533e]">{post.category}</p>
      <h1 className="my-5 text-3xl font-semibold leading-tight tracking-tight md:text-5xl">{post.title}</h1>
      <p className="text-lg leading-relaxed text-[#514339]">{post.description}</p>
      <p className="my-6 text-sm text-muted">By {post.author}{post.publishedAt && <> · <time dateTime={post.publishedAt}>{post.publishedAt.slice(0,10)}</time></>}</p>
      <BlogCover cover={post.cover} title={post.title} />
    </div>
    <BlogBody post={post}>{children}</BlogBody>
    {footer}
  </article>;
}
