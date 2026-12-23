import BlogFaq from "@/components/editorial/BlogFaq";
import { visibleArticles } from '@/lib/server/blog-editorial';
import { publishedBlog } from '@/lib/server/blogs';
import { BlogBody, blogMetadata } from '@/components/editorial/BlogArticle';
﻿import { notFound } from 'next/navigation';
import Link from 'next/link';
import Container from '@/components/ui/Container';
import Image from '@/components/ui/Photograph';
import { typography } from '@/lib/typography';
import {
  groupArticleBlocks,
  type ArticleBlockGroup,
  type ArticleBlock,
  type ArticleSection,
} from '@/lib/server/content';
import { pageMetadata, canonicalUrl, siteUrl } from '@/lib/seo';
import JsonLd from '@/components/seo/JsonLd';
import { breadcrumbs } from '@/lib/structured-data';

type Context = { params: Promise<{ slug: string }> };

function ArticleContentBlock({ block }: { block: ArticleBlock }) {
  if (block.type === 'paragraph') {
    return (
      <p className="mb-6 text-[17px] leading-[1.95] text-[#626b62]">
        {block.text}
      </p>
    );
  }

  if (block.type === 'heading') {
    return <h3 className="mb-4 mt-7 text-[21px] font-medium">{block.text}</h3>;
  }

  if (block.type === 'list') {
    return (
      <ul className="mb-6 list-disc space-y-2 pl-6 text-[17px] leading-8 text-[#626b62]">
        {block.items.map((item, i) => <li key={i}>{item}</li>)}
      </ul>
    );
  }

  if (block.type === 'table') {
    return (
      <div className="mb-6 max-w-full overflow-x-auto rounded-xl">
        <table className="w-full min-w-[420px] border-collapse text-left text-[15px]">
          <thead className="bg-cream">
            <tr>
              {block.headers.map((header, i) => (
                <th
                  key={i}
                  scope="col"
                  className="border border-[#dedbd2] p-3 font-semibold"
                >
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {block.rows.map((row, i) => (
              <tr key={i}>
                {row.map((cell, j) => (
                  <td key={j} className="border border-[#dedbd2] p-3 align-top">
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return null;
}

function SectionText({ section }: { section: ArticleSection }) {
  return (
    <>
      <h2 className="mb-5 text-[26px] font-medium">{section.heading}</h2>

      {section.blocks
        ? section.blocks.map((block, i) => (
            <ArticleContentBlock key={i} block={block} />
          ))
        : section.paragraphs.map((paragraph, i) => (
            <p key={i} className="mb-6 text-[17px] leading-[1.95] text-[#626b62]">
              {paragraph}
            </p>
          ))}
    </>
  );
}

function ArticleSectionView({
  section,
  imageOnRight,
  showImage,
}: {
  section: ArticleSection;
  imageOnRight: boolean;
  showImage: boolean;
}) {
  // Keep the existing single-column layout for sections without images.
  if (!showImage || !section.image) {
    return (
      <section className="mx-auto mb-9 w-full min-w-0 max-w-[760px]">
        <SectionText section={section} />
      </section>
    );
  }

  // On mobile, the image always appears first.
  // On desktop, alternate the image between the left and right columns.
  return (
    <section className="mx-auto my-8 grid w-full min-w-0 max-w-6xl items-center gap-6 rounded-2xl border border-[#e8dfd5] bg-[#fffdfa] p-4 sm:p-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:gap-8 lg:my-12 lg:gap-10 lg:p-8">
      <div
        className={`w-full min-w-0 overflow-hidden rounded-2xl bg-[#f5f0e9] ring-1 ring-[#e8dfd5] ${
          imageOnRight ? 'md:order-2' : 'md:order-1'
        }`}
      >
        <Image
          src={section.image}
          alt={section.imageAlt || section.heading}
          width={1200}
          height={900}
          sizes="(max-width: 767px) 90vw, (max-width: 1279px) 45vw, 552px"
          className="block h-auto w-full object-contain object-center"
        />
      </div>

      <div
        className={`min-w-0 [&>p:last-child]:mb-0 ${
          imageOnRight ? 'md:order-1' : 'md:order-2'
        }`}
      >
        <SectionText section={section} />
      </div>
    </section>
  );
}

// Articles may use image blocks inside each main section.
// Render each subheading and its own description alongside its image.
function InlineImageSectionView({
  section,
  groups,
  startImageIndex,
}: {
  section: ArticleSection;
  groups: ArticleBlockGroup[];
  startImageIndex: number;
}) {
  if (!section.blocks?.length) {
    return (
      <section className="mx-auto mb-9 w-full min-w-0 max-w-[760px]">
        <SectionText section={section} />
      </section>
    );
  }

  let imageIndex = startImageIndex;

  return (
    <section className="mx-auto mb-9 w-full">
      <h2 className="mx-auto mb-5 max-w-[760px] text-[26px] font-medium">
        {section.heading}
      </h2>

      {groups.map((group, groupIndex) => {
        if (!group.images.length) {
          return (
            <div key={groupIndex} className="mx-auto max-w-[760px]">
              {group.blocks.map((block, i) => (
                <ArticleContentBlock key={i} block={block} />
              ))}
            </div>
          );
        }

        const imageOnRight = imageIndex++ % 2 === 1;

        return (
          <div
            key={groupIndex}
            className={`mx-auto my-8 grid w-full min-w-0 max-w-6xl items-center gap-6 rounded-2xl border border-[#e8dfd5] bg-[#fffdfa] p-4 sm:p-6 md:gap-8 lg:my-12 lg:gap-10 lg:p-8 ${group.blocks.length ? 'md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]' : ''}`}
          >
            <div className={`grid min-w-0 gap-4 ${imageOnRight ? 'md:order-2' : 'md:order-1'}`}>
              {group.images.map((image, i) => (
                <div
                  key={`${image.src}-${i}`}
                  className="w-full min-w-0 overflow-hidden rounded-2xl bg-[#f5f0e9] ring-1 ring-[#e8dfd5]"
                >
                  <Image
                    src={image.src}
                    alt={image.alt || section.heading}
                    width={1200}
                    height={900}
                    sizes="(max-width: 767px) 90vw, (max-width: 1279px) 45vw, 552px"
                    className="block h-auto w-full object-contain object-center"
                  />
                </div>
              ))}
            </div>

            {group.blocks.length > 0 && <div className={`min-w-0 [&>h3:first-child]:mt-0 [&>p:last-child]:mb-0 ${imageOnRight ? 'md:order-1' : 'md:order-2'}`}>
              {group.blocks.map((block, i) => (
                <ArticleContentBlock key={i} block={block} />
              ))}
            </div>}
          </div>
        );
      })}
    </section>
  );
}

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: Context) {
  const { slug } = await params;
  const post = await publishedBlog(slug);
  if (post?.id.startsWith('inspiration:') && post.revision) return blogMetadata(slug);
  const article = (await visibleArticles()).find((a) => a.slug === slug);

  if (!article) notFound();

  return pageMetadata(
    article.seoTitle || article.title,
    article.description,
    `/inspiration/${slug}`,
    {
      type: 'article',
      image: article.image,
      imageAlt:
        article.imageAlt ||
        'Curtain folds and fabric detail illustrating this guide',
    },
  );
}

export default async function Article({ params }: Context) {
  const { slug } = await params;
  const articles = await visibleArticles();
  const post = await publishedBlog(slug);
  const article = articles.find((a) => a.slug === slug);

  if (!article) notFound();

  const related = articles
    .filter(
      (a) =>
        article.relatedSlugs?.includes(a.slug) ||
        (!article.relatedSlugs && a.slug !== slug),
    )
    .slice(0, 3);

  const sectionImages = (article.sections || []).flatMap((section) => [
    ...(section.image ? [section.image] : []),
    ...groupArticleBlocks(section.blocks || []).flatMap((group) =>
      group.images.map((image) => image.src),
    ),
  ]);

  const hasSectionImages = sectionImages.length > 0;

  const schema = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: article.title,
    description: article.description,
    image: [...new Set([article.image, ...sectionImages])].map((image) => canonicalUrl(image)),
    mainEntityOfPage: canonicalUrl(`/inspiration/${slug}`),
    inLanguage: 'en-IN',
    publisher: { '@id': `${siteUrl}/#organization` },
    ...(article.publishedAt ? { datePublished: article.publishedAt } : {}),
    ...(article.updatedAt ? { dateModified: article.updatedAt } : {}),
  };

  const faqSchema = article.faqs?.length
    ? {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: article.faqs.map((faq) => ({
          '@type': 'Question',
          name: faq.question,
          acceptedAnswer: { '@type': 'Answer', text: faq.answer },
        })),
      }
    : null;

  // Count illustrated sections only: the intro and other text-only sections
  // must not change the left/right image sequence.
  let illustratedSectionIndex = 0;

  const Body = ({ children }: { children: React.ReactNode }) =>
    post?.id.startsWith('inspiration:') ? <BlogBody post={post}>{children}</BlogBody> : children;

  return (
    <Container as="section" className="py-12 md:py-20">
      <JsonLd data={schema} />
      {faqSchema && <JsonLd data={faqSchema} />}
      <JsonLd
        data={breadcrumbs([
          { name: 'Home', path: '/' },
          { name: 'Inspiration', path: '/inspiration' },
          { name: article.title, path: `/inspiration/${slug}` },
        ])}
      />

      <nav aria-label="Breadcrumb" className="mb-8 flex flex-wrap gap-3 text-[12px] text-muted">
        <Link href="/">Home</Link>
        <span>/</span>
        <Link href="/inspiration">Inspiration</Link>
        <span aria-current="page">{article.title}</span>
      </nav>

      <article className={`mx-auto ${hasSectionImages ? 'max-w-6xl' : 'max-w-4xl'}`}>
        <div className="mx-auto max-w-4xl">
          <p className="mb-5 text-[12px] uppercase tracking-[2px] text-bronze">
            THE CURTAIN JOURNAL / PRACTICAL INSPIRATION
          </p>

          <h1 className={typography.page}>{article.title}</h1>

          <p className={`text-muted ${typography.body}`}>{article.description}</p>

          {!!post?.revision && <p>{post.category} ? By {post.author}</p>}
          {article.publishedAt && (
            <p className="text-sm text-muted">
              Published <time dateTime={article.publishedAt}>{article.publishedAt}</time>
            </p>
          )}

          <div className="my-8 overflow-hidden rounded-2xl bg-[#f5f0e9] ring-1 ring-[#e8dfd5]">
            <Image
              src={article.image}
              alt={article.imageAlt || 'Curtain folds and fabric detail illustrating this guide'}
              width={1600}
              height={900}
              sizes="(max-width:1023px) 90vw,896px"
              className="block h-auto w-full object-contain object-center"
              priority
            />
          </div>
        </div>

        <Body>
        {article.body.map((paragraph, i) => (
          <p key={i} className="mx-auto mb-7 max-w-[760px] text-[17px] leading-[1.95] text-[#626b62]">
            {paragraph}
          </p>
        ))}

        {article.sections?.map((section) => {
          const groups = groupArticleBlocks(section.blocks || []);
          if (groups.some((group) => group.images.length > 0)) {
            const inlineGroups = section.image && !groups.some((group) =>
              group.images.some((image) => image.src === section.image),
            )
              ? [...groupArticleBlocks([{ type: 'image', src: section.image, alt: section.imageAlt || section.heading }]), ...groups]
              : groups;
            const startImageIndex = illustratedSectionIndex;
            illustratedSectionIndex += inlineGroups.filter((group) => group.images.length > 0).length;

            return (
              <InlineImageSectionView
                key={section.heading}
                section={section}
                groups={inlineGroups}
                startImageIndex={startImageIndex}
              />
            );
          }

          const showImage = hasSectionImages && Boolean(section.image);
          const imageOnRight = showImage
            ? illustratedSectionIndex++ % 2 === 1
            : false;

          return (
            <ArticleSectionView
              key={section.heading}
              section={section}
              imageOnRight={imageOnRight}
              showImage={showImage}
            />
          );
        })}

        {article.faqs?.length ? (
          <section className="mx-auto mb-9 w-full min-w-0 max-w-[760px]">
            <h2 className="mb-6 text-[26px] font-medium">
              Frequently Asked Questions (FAQs)
            </h2>

            <BlogFaq items={article.faqs} />
          </section>
        ) : null}
        </Body>
      </article>

      <aside className="mx-auto mt-10 max-w-[760px] border-y border-solid border-[#dedbd2] py-7">
        <h2 className="text-[24px] font-medium">Put your curtain ideas into context.</h2>

        <p className="text-[15px] leading-7 text-muted">
          Explore the illustrative fabric library and ask for physical samples and confirmed
          specifications before choosing a real fabric.
        </p>

        <div className="flex flex-wrap gap-6 text-sm">
          <Link href="/collections" className="inline-flex min-h-11 items-center underline">
            Explore curtain fabric references
          </Link>
          <Link href="/studio" className="inline-flex min-h-11 items-center underline">
            Try a supported Studio preview
          </Link>
          <Link href="/measure" className="inline-flex min-h-11 items-center underline">
            Plan your curtain measurements
          </Link>
          <Link href="/contact" className="inline-flex min-h-11 items-center underline">
            Send a fabric enquiry
          </Link>
        </div>
      </aside>

      <section className="mx-auto mt-10 max-w-6xl border-t border-solid border-[#dedbd2] pt-10">
        <h2 className={typography.card}>Continue reading</h2>

        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
          {related.map((item) => (
            <Link key={item.slug} href={`/inspiration/${item.slug}`}>
              <div className="relative aspect-[16/9] overflow-hidden rounded-xl bg-[#f5f0e9]">
                <Image
                  src={item.image}
                  alt={item.imageAlt || 'Curtain texture and room reference'}
                  fill
                  sizes="(max-width:639px) 90vw,448px"
                  className="object-cover object-center"
                />
              </div>
              <h3 className="mt-5 text-[23px] font-medium">{item.title}</h3>
            </Link>
          ))}
        </div>
      </section>
    </Container>
  );
}
