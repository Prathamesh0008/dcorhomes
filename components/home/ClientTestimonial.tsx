
import Image from "next/image";
import { Star, UserRound } from "lucide-react";
import { typography } from "@/lib/typography";

type ClientTestimonialProps = {
  quote: string;
  name: string;
  details: string;
  rating?: number;
  avatar?: string | null;
  placeholder?: boolean;
};

export default function ClientTestimonial({
  quote,
  name,
  details,
  rating = 5,
  avatar = null,
  placeholder = false,
}: ClientTestimonialProps) {
  return (
    <figure className="m-0 w-full select-none text-left">

      {/* Star Rating */}
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
        <div
          role="img"
          aria-label={`${rating} out of 5 stars`}
          className="flex gap-1 text-bronze"
        >
          {[1, 2, 3, 4, 5].map(star => (
            <Star
              key={star}
              aria-hidden="true"
              className={`size-4 md:size-5 ${
                star <= rating ? "fill-current" : ""
              }`}
            />
          ))}
        </div>

        {placeholder && (
          <span className="text-xs text-muted">
            Sample testimonial
          </span>
        )}
      </div>

      {/* Client Review */}
      <blockquote className="m-0">
        <p
          className={`m-0 ${typography.body} text-ink md:text-lg`}
        >
          {quote}
        </p>
      </blockquote>

      {/* Client Information */}
      <figcaption className="mt-6 flex items-center gap-3 md:mt-8 md:gap-4">

        <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-full bg-sand text-muted md:size-14">
          {avatar ? (
            <Image
              src={avatar}
              alt=""
              width={56}
              height={56}
              draggable={false}
              className="size-full object-cover"
            />
          ) : (
            <UserRound
              aria-hidden="true"
              className="size-6 md:size-7"
            />
          )}
        </span>

        <div className="min-w-0">
          <p className="m-0 font-bold text-ink">
            {name}
          </p>

          <p className="mb-0 mt-0.5 text-sm text-muted">
            {details}
          </p>
        </div>

      </figcaption>

    </figure>
  );
}
