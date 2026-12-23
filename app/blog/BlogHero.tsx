"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useState } from "react";

type Slide = { slug: string; image: string; imageAlt: string; heading: string; summary: string };

export default function BlogHero({ slides }: { slides: Slide[] }) {
  const [index, setIndex] = useState(0);
  const slide = slides[index];
  if (!slide) return null;

  return (
    <section aria-label="Featured articles" aria-roledescription="carousel" className="relative isolate bg-[#f6efe6]">
      <div className="absolute inset-y-0 right-0 -z-10 hidden w-[70%] md:block">
        <Image key={slide.slug} src={slide.image} alt={slide.imageAlt} unoptimized={slide.image.startsWith('/api/')} fill priority sizes="70vw" className="object-cover" />
        <div className="absolute inset-0 bg-[linear-gradient(90deg,#f6efe6,rgba(246,239,230,.78)_10%,transparent_38%)]" />
      </div>
      <div className="mx-auto flex w-[90%] max-w-[1440px] flex-col justify-center pt-9 md:min-h-[clamp(460px,47vw,760px)] md:py-16">
        <h1 className="mb-5 text-sm font-semibold">Dcorhome Curtain Blog</h1>
        <div aria-live="polite" className="md:w-[42%]">
          <h2 className="mb-5 max-w-[11ch] text-[clamp(2.5rem,5vw,5rem)] font-semibold leading-[1.06] tracking-[-.045em]">{slide.heading}</h2>
          <p className="mb-7 max-w-[34ch] text-[clamp(1rem,1.25vw,1.25rem)] leading-relaxed text-[#514339]">{slide.summary}</p>
          {/* <Link href={`/inspiration/${slide.slug}`} className="inline-flex min-h-12 items-center gap-5 rounded-sm bg-[#302119] px-6 text-xs font-semibold uppercase tracking-wider text-white transition-colors hover:bg-[#654632]">
            Read the guide <ArrowRight size={17} />
          </Link> */}
        </div>
      </div>
      <div className="relative mt-6 aspect-[3/2] md:hidden">
        <Image src={slide.image} alt={slide.imageAlt} unoptimized={slide.image.startsWith('/api/')} fill priority sizes="100vw" className="object-cover" />
      </div>
      <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 rounded-full bg-black/25 px-1">
        {slides.map((item, i) => (
          <button key={item.slug} type="button" aria-label={item.heading} aria-pressed={i === index} onClick={() => setIndex(i)} className="grid size-9 place-items-center bg-transparent p-0">
            <span className={`h-2 rounded-full bg-white ${i === index ? "w-4" : "w-2 opacity-60"}`} />
          </button>
        ))}
      </div>
    </section>
  );
}
