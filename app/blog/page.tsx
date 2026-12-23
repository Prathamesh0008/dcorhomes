
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, BedDouble, Layers, Palette, Ruler, Sofa, Sun, SwatchBook, FoldVertical, PanelsTopLeft } from "lucide-react";
import { editorialContent } from "@/lib/server/content";
import { pageMetadata } from "@/lib/seo";
import BlogHero from "./BlogHero";
import VisualizerGuide, { article, path, RoomComparison } from "./ai-curtain-visualizers/VisualizerGuide";

import HotelGuide, { article as hotelArticle, path as hotelPath, HotelCover } from "./curtain-fabrics-for-hotels-and-resorts-in-India/HotelGuide";

const bannerSizes = new Map([
  ["best-curtain-designs-for-indian-homes-2027", { width: 874, height: 699 }],
  ["modern-curtain-designs-for-2bhk-and-3bhk-flats", { width: 1672, height: 941 }],
]);

export const metadata = pageMetadata("Curtain Blog", "Curtain ideas and practical guides for your home.", "/blog");

const features = [
  { slug: "sheer-vs-blackout", heading: "The right light for your room", summary: "See how sheers soften the sun and when to choose blackout curtains for privacy and sleep." },
  { slug: "floor-to-ceiling-curtains", heading: "From ceiling to floor", summary: "Measure the drop and test the hem so your curtains fall evenly across the room." },
  { slug: "best-curtain-designs-for-indian-homes-2027", heading: "Colour ideas for 2027", summary: "Explore warm neutrals, layered fabrics and rich colour combinations for Indian homes." },
];

const shortcuts = [
  { slug: "measure-windows-for-curtains", icon: Ruler, label: "Measuring", detail: "Width and drop" },
  { slug: "layer-sheer-main-curtains", icon: Layers, label: "Layering", detail: "Sheers and drapes" },
  { slug: "linen-vs-velvet-curtains", icon: SwatchBook, label: "Fabric guide", detail: "Linen or velvet" },
  { slug: "curtain-pleats-and-lengths", icon: FoldVertical, label: "Finishing touches", detail: "Pleats and hems" },
];  

const topics = [
  { slug: "choosing-living-room-curtains", icon: Sofa, label: "Living room", image: "Blog_Images/b1.png" },
  { slug: "bedroom-curtain-colours", icon: BedDouble, label: "Bedroom", image: "Blog_Images/b6.png" },
  { slug: "sheer-vs-blackout", icon: Sun, label: "Light & privacy", image: "sheer-window.jpg" },
  { slug: "curtain-colors-modern-homes", icon: Palette, label: "Colour ideas", image: "Blog_Images/b5.png" },
  { slug: "floor-to-ceiling-curtains", icon: PanelsTopLeft, label: "Curtain length", image: "atelier-interior.jpg" },
];

const sectionTitle = "mb-6 text-center text-sm font-bold uppercase tracking-[.09em] md:text-base";

export default async function Blog() {
  const { articles } = await editorialContent();
  const slides = features.flatMap(feature => {
    const post = articles.find(article => article.slug === feature.slug);
    return post ? [{ ...feature, image: post.image, imageAlt: post.imageAlt || post.title }] : [];
  });
  const posts = articles.sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""));
  const guides = [
    { article: hotelArticle, path: hotelPath, cover: <HotelCover />, Guide: HotelGuide },
    { article, path, cover: <RoomComparison />, Guide: VisualizerGuide },
    ...posts.flatMap(post => {
      const size = bannerSizes.get(post.slug);
      if (!size) return [];
      return [{
        article: post,
        path: `/inspiration/${post.slug}`,
        cover: <Image src={post.image} alt={post.imageAlt || post.title} {...size} sizes="(max-width: 767px) 90vw, 30vw" className="h-auto w-full rounded-lg" />,
        Guide: null,
      }];
    }),
  ];
  const gridPosts = posts.filter(post => !bannerSizes.has(post.slug));

  return (
    <div className="bg-[#fffdfa] pb-16 text-[#2e211b]">
      <BlogHero slides={slides} />
      <div className="mx-auto w-[90%] max-w-[1440px]">
        <nav aria-label="Practical guides" className="grid grid-cols-2 gap-x-3 gap-y-6 py-9 md:grid-cols-4 md:py-12">
          {shortcuts.map(({ slug, icon: Icon, label, detail }) => (
            <Link key={slug} href={`/inspiration/${slug}`} className="group flex items-center gap-2 md:justify-center lg:gap-4">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#f5f0ea] transition-colors group-hover:bg-[#ebddcf] lg:size-12">
                <Icon size={22} strokeWidth={1.4} />
              </span>
              <span className="text-xs font-semibold sm:text-sm lg:text-base">{label}
                <span className="mt-1 block text-[11px] font-normal text-[#6a5c51] sm:text-xs lg:text-sm">{detail}</span>
              </span>
            </Link>
          ))}
        </nav>

        {/* <section className="mt-4">
          <h2 className={sectionTitle}>Browse by topic</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5 lg:gap-5">
            {topics.map(({ slug, icon: Icon, label, image }) => (
              <Link key={slug} href={`/inspiration/${slug}`} className="group overflow-hidden rounded-lg bg-[#f7f3ed] text-center last:max-sm:col-span-2">
                <div className="relative aspect-square overflow-hidden group-last:max-sm:aspect-[2.1]">
                  <Image src={`/images/${image}`} alt="" fill sizes="(max-width:639px) 50vw, 18vw" className="object-cover transition-transform duration-500 group-hover:scale-105" />
                </div>
                <span className="flex flex-col items-center gap-2 px-1 py-4 text-xs font-semibold lg:text-base">
                  <Icon size={22} strokeWidth={1.4} />{label}
                </span>
              </Link>
            ))}
          </div>
        </section> */}
{/* 
        <aside className="relative isolate my-10 overflow-hidden rounded-lg bg-[#ddc3a9] px-[5%] py-8 md:my-14 md:py-[5%]">
          <Image src="/images/linen-detail.jpg" alt="" fill sizes="90vw" className="-z-20 object-cover" />
          <div className="absolute inset-0 -z-10 bg-[linear-gradient(90deg,#e6d1ba_5%,#e6d1bada_36%,transparent_90%)]" />
          <p className="mb-3 text-xs font-bold uppercase tracking-widest">Fabric guide</p>
          <h2 className="mb-2 text-3xl font-semibold tracking-tight md:text-5xl">Linen or velvet?</h2>
          <p className="mb-6 max-w-[32ch] text-sm leading-relaxed md:text-base">Compare texture, drape and the way each fabric catches the light.</p>
          <Link href="/inspiration/linen-vs-velvet-curtains" className="inline-flex min-h-11 items-center gap-4 rounded-sm bg-[#302119] px-5 text-xs font-semibold uppercase tracking-wider text-white hover:bg-[#654632]">
            Compare fabrics <ArrowRight size={16} />
          </Link>
        </aside> */}

        <section>
          <h2 className={sectionTitle}>Latest articles</h2>
          {guides.map(({ article, path, cover, Guide }) => (
            <article key={path} className="mb-10 overflow-hidden rounded-lg bg-[#f7f3ed]">
              <div className="grid items-center md:grid-cols-[minmax(240px,32%)_1fr]">
                <Link href={path}>{cover}</Link>
                <div className="p-6 md:px-[8%]">
                  <h3 className="mb-4 max-w-[26ch] text-2xl font-semibold leading-tight tracking-tight lg:text-4xl">
                    <Link href={path} className="hover:underline">{article.title}</Link>
                  </h3>
                  <p className="mb-6 max-w-[60ch] leading-relaxed text-[#514339]">{article.description}</p>
                  <Link href={path} className="inline-flex min-h-11 items-center gap-4 rounded-sm bg-[#302119] px-5 text-xs font-semibold uppercase tracking-wider text-white hover:bg-[#654632]">
                    Read article <ArrowRight size={16} />
                  </Link>
                </div>
              </div>
              {Guide && (
                <details className="border-t border-[#e6dacf]">
                  <summary className="cursor-pointer px-6 py-4 text-center text-sm font-semibold hover:underline">Read the full guide on this page</summary>
                  <div className="bg-[#fffdfa] px-4"><Guide /></div>
                </details>
              )}
            </article>
          ))}
          <div className="grid grid-cols-2 gap-x-4 gap-y-9 md:grid-cols-3 lg:grid-cols-5 lg:gap-x-5">
            {gridPosts.map(post => (
              <Link key={post.slug} href={`/inspiration/${post.slug}`} className="group">
                <div className="relative aspect-[5/4] overflow-hidden rounded-lg bg-[#f7f3ed]">
                  <Image src={post.image} alt={post.imageAlt || post.title} fill sizes="(max-width:767px) 45vw, (max-width:1023px) 30vw, 18vw" className="object-cover" />
                </div>
                <h3 className="mb-2 mt-4 text-sm font-semibold leading-snug group-hover:underline md:text-base">{post.title}</h3>
                <span className="inline-flex items-center gap-2 text-xs text-[#73533e]">Read article <ArrowRight size={14} /></span>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
