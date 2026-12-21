import Link from "next/link";
import JsonLd from "@/components/seo/JsonLd";
import { canonicalUrl, pageMetadata } from "@/lib/seo";
import HotelGuide, { article, faqs, path, HotelCover } from "./HotelGuide";

export const metadata = pageMetadata(article.title, article.description, path, { type: "article" });

export default function HotelArticle() {
  return (
    <article className="mx-auto w-[90%] max-w-[820px] py-10 text-[#302119] md:py-16">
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
      <Link href="/blog" className="text-sm font-medium hover:underline">← Back to the blog</Link>
      <h1 className="my-8 text-4xl font-semibold leading-tight tracking-tight md:text-5xl">{article.title}</h1>
      <HotelCover />
      <HotelGuide />
    </article>
  );
}
