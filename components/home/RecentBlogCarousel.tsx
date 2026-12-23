import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { blogPath, type Blog } from '@/lib/blog';
import Container from '@/components/ui/Container';

type RecentBlogCarouselProps = {
  articles: Blog[];
};

export default function RecentBlogCarousel({
  articles,
}: RecentBlogCarouselProps) {
  if (!articles.length) return null;

  return (
    <section
      aria-labelledby="recent-blog-heading"
      className="w-full bg-white py-8 md:py-12"
      style={{ fontFamily: "'Manrope', sans-serif" }}
    >
      <Container>
        <h2
          id="recent-blog-heading"
          className="heading mb-8 text-center text-[28px] font-semibold leading-tight text-[#243A2E] md:mb-10 md:text-[34px]"
        >
          Our Recent Blog
        </h2>

        <div
          aria-label="Recent blog articles"
          className="@container overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <div className="flex items-stretch gap-5 md:gap-6">
            {articles.map((article) => (
              <Link
                key={article.id}
                href={blogPath(article)}
                className="group flex h-full w-[84cqw] shrink-0 flex-col overflow-hidden bg-[#EAEAEA] transition-shadow duration-300 hover:shadow-md sm:w-[calc((100cqw-1.25rem)/2)] md:w-[calc((100cqw-3rem)/3)] lg:w-[calc((100cqw-4.5rem)/4)]"
              >
                <div className="aspect-[16/9] w-full overflow-hidden bg-[#E5E2DC]">
                  <img
                    src={
                      article.slug === 'best-curtain-designs-for-indian-homes-2027'
                        ? '/images/Blog_Images/best.png'
                        : article.cover
                    }
                    alt={article.title}
                    loading="lazy"
                    decoding="async"
                    draggable={false}
                    className="h-full w-full object-contain"
                  />
                </div>

                <div className="flex flex-1 flex-col px-5 py-5">
                  <p className="mb-2 text-[13px] font-medium text-[#B65E43]">
                    {article.category}
                  </p>
                  <h3 className="mb-3 line-clamp-2 text-[19px] font-semibold leading-[1.4] text-[#252D3B] transition-colors group-hover:text-[#34563E] md:text-[21px]">
                    {article.title}
                  </h3>
                  <span className="mt-auto inline-flex items-center gap-2 pt-2 text-[13px] font-medium text-[#34563E]">
                    Read more
                    <ArrowRight size={15} />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </div>

        <div className="mt-7 text-center">
          <Link
            href="/blog"
            className="inline-flex items-center gap-3 border-b border-solid border-[#34563E] pb-1 text-sm font-semibold text-[#34563E] transition-colors hover:text-[#505C82]"
          >
            View all blogs
            <ArrowRight size={15} />
          </Link>
        </div>
      </Container>
    </section>
  );
}
