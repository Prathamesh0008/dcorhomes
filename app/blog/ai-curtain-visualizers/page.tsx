import { GuideRecommendations } from '@/components/editorial/ContinueReading';
import { notFound } from 'next/navigation';
import { publishedBlog } from '@/lib/server/blogs';
import { BlogArticle, BlogCover, blogMetadata } from '@/components/editorial/BlogArticle';
import Link from "next/link";
import JsonLd from "@/components/seo/JsonLd";
import { canonicalUrl, pageMetadata } from "@/lib/seo";
import VisualizerGuide, { article, faqs, path } from "./VisualizerGuide";

export const dynamic = 'force-dynamic';
const slug = path.slice('/blog/'.length);
export async function generateMetadata() {
  const post = await publishedBlog(slug);
  if (!post) notFound();
  return post.revision ? blogMetadata(slug) : pageMetadata(article.title, article.description, path, { type: "article" });
}

export default async function VisualizerArticle() {
  const post = await publishedBlog(slug);
  if (!post) notFound();
  if (post.revision) return <BlogArticle post={post} footer={<GuideRecommendations currentSlug={slug} />}><VisualizerGuide /></BlogArticle>;
  return (
    <article className="mx-auto w-[90%] max-w-[1152px] py-10 text-[#302119] md:py-16">
      <JsonLd data={{
        "@context": "https://schema.org",
        "@type": "Article",
        headline: article.title,
        description: article.description,
        image: canonicalUrl(article.image),
        mainEntityOfPage: canonicalUrl(path),
      }} />
      <JsonLd data={{
        "@context": "https://schema.org",
        "@type": "FAQPage",
        mainEntity: faqs.map(({ question, answer }) => ({
          "@type": "Question",
          name: question,
          acceptedAnswer: { "@type": "Answer", text: answer },
        })),
      }} />
      <div className="mx-auto max-w-[820px]">
        <Link href="/blog" className="text-sm font-medium hover:underline">← Back to the blog</Link>
        <h1 className="my-8 text-4xl font-semibold leading-tight tracking-tight md:text-5xl">{article.title}</h1>
        <BlogCover cover={post.cover} title={post.title} />
      </div>
      <VisualizerGuide />
      <GuideRecommendations currentSlug={slug} />
    </article>
  );
}
