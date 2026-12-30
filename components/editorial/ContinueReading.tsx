import Link from 'next/link';
import Image from '@/components/ui/Photograph';
import { typography } from '@/lib/typography';
import { blogPath, type Blog } from '@/lib/blog';
import { originals } from '@/lib/server/blog-originals';
import { publishedBlogs } from '@/lib/server/blogs';

export async function GuideRecommendations({ currentSlug }: { currentSlug: string }) {
  const originalIds = new Set(originals.map(post => post.id));
  const blogs = await publishedBlogs();
  const related = blogs.filter(post => originalIds.has(post.id) && post.slug !== currentSlug);
  return <ContinueReading related={related} />;
}

export function ContinueReading({ related }: { related: Blog[] }) {
  if (!related.length) return null;
  return (
    <section className="mx-auto mt-10 max-w-6xl border-t border-solid border-[#dedbd2] pt-10">
      <h2 className={typography.card}>Continue reading</h2>

      <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
        {related.map((item) => (
          <Link key={item.id} href={blogPath(item)} className="block">
            <div className="relative aspect-video overflow-hidden rounded-xl bg-[#f5f0e9]">
              <Image
                src={item.cover}
                alt={item.title}
                fill
                sizes="(max-width:639px) 90vw,448px"
                className="object-contain object-center"
              />
            </div>
            <h3 className="mt-5 text-[23px] font-medium">{item.title}</h3>
          </Link>
        ))}
      </div>
    </section>
  );
}
