import Image from 'next/image';
import { Star, UserRound } from 'lucide-react';
import Container from '@/components/ui/Container';
import { typography } from '@/lib/typography';

type ClientTestimonialProps = {
  quote: string;
  name: string;
  details: string;
  imageSrc?: string;
  placeholder?: boolean;
};

export function ClientTestimonial({ quote, name, details, imageSrc, placeholder }: ClientTestimonialProps) {
  return (
    <figure className="m-0 text-left">
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
        <div role="img" aria-label="5 out of 5 stars" className="flex gap-1 text-bronze">
          {[1, 2, 3, 4, 5].map(star => (
            <Star key={star} aria-hidden="true" className="size-4 fill-current md:size-5" />
          ))}
        </div>
        {placeholder && <span className="text-xs text-muted">Sample testimonial</span>}
      </div>
      <blockquote className="m-0">
        <p className={`m-0 ${typography.body} text-ink md:text-lg`}>{quote}</p>
      </blockquote>
      <figcaption className="mt-6 flex items-center gap-3 md:mt-8 md:gap-4">
        <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-full bg-sand text-muted md:size-14">
          {imageSrc ? (
            <Image src={imageSrc} alt="" width={56} height={56} className="size-full object-cover" />
          ) : (
            <UserRound aria-hidden="true" className="size-6 md:size-7" />
          )}
        </span>
        <div className="min-w-0">
          <p className="m-0 font-bold text-ink">{name}</p>
          <p className="mb-0 mt-0.5 text-sm text-muted">{details}</p>
        </div>
      </figcaption>
    </figure>
  );
}

export default function HomeClientExperiences() {
  return (
   
<section
  aria-labelledby="home-client-experiences"
  className="w-full bg-[#F5F2EB] py-6 md:py-9"
>
  <Container>
    <h2
      id="home-client-experiences"
      className="heading mb-5 text-center text-[26px] font-semibold leading-tight text-[#243A2E] md:mb-6 md:text-[32px]"
    >
      Client Experiences
    </h2>

    <div className="mx-auto w-full max-w-[850px] px-2 sm:px-6 md:px-8">
      <ClientTestimonial
        quote="DCOR HOME has become my go-to partner for custom curtains. The fabric quality, precise measurements, and elegant finishes always impress my clients."
        name="Riya Mehta"
        details="Interior Designer, Mumbai"
        placeholder
      />
    </div>
  </Container>
</section>

  );
}
