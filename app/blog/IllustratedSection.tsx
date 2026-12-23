import type { ReactNode } from "react";
import Image from "next/image";

export default function IllustratedSection({
  src,
  alt,
  width,
  height,
  imageOnRight = false,
  children,
}: {
  src: string;
  alt: string;
  width: number;
  height: number;
  imageOnRight?: boolean;
  children: ReactNode;
}) {
  return (
    <section className="my-10 flow-root rounded-2xl border border-[#e8dfd5] bg-[#fffdfa] p-4 md:p-6 lg:my-14 lg:p-8 [&>h2:first-of-type]:mt-0 [&>p:last-child]:mb-0">
      <Image
        src={src}
        alt={alt}
        width={width}
        height={height}
        sizes="(max-width: 767px) 90vw, (max-width: 1279px) 50vw, 600px"
        className={`mb-6 block h-auto w-full rounded-2xl md:w-[52%] lg:w-[55%] ${
          imageOnRight ? "md:float-right md:ml-8" : "md:float-left md:mr-10"
        }`}
      />
      {children}
    </section>
  );
}
