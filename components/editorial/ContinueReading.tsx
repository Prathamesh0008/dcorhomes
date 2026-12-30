import Link from 'next/link';
import Image from '@/components/ui/Photograph';
import { typography } from '@/lib/typography';
import { visibleArticles } from '@/lib/server/blog-editorial';
import { CURTAIN_TRENDS_SLUG, type EditorialArticle } from '@/lib/server/content';

const guideRecommendations = [
  'linen-vs-velvet-curtains',
  'layer-sheer-main-curtains',
  CURTAIN_TRENDS_SLUG,
];

export async function GuideRecommendations() {
  const articles = await visibleArticles();
  const related = guideRecommendations.flatMap(slug =>
    articles.filter(article => article.slug === slug)
  );
  return <ContinueReading related={related} />;
}

export function ContinueReading({ related }: { related: EditorialArticle[] }) {
  if (!related.length) return null;
  return (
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
  );
}
