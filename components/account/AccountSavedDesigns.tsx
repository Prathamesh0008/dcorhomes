import Link from 'next/link';
import { ArrowUpRight, Bookmark } from 'lucide-react';
import { DesignImage } from '@/components/design-catalogue/controls';
import { catalogueImage } from '@/lib/design-catalogue';

type Design = { id: string; name: string };

export default function AccountSavedDesigns({ designs }: { designs: Design[] | null }) {
  if (!designs?.length) {
    return (
      <div className="rounded-xl border border-[#E8DFD2] bg-[#FFFDFA] p-6 text-center">
        <Bookmark size={23} strokeWidth={1.5}/>
        <p role="status" className="mb-0 mt-3 text-sm">
          {designs ? 'No curtain designs saved to this account yet.' : 'Unable to load your designs. Please try again later.'}
        </p>
      </div>
    );
  }

  return (
    <section aria-label="Saved curtain designs" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {designs.map(({ id, name }) => (
        <Link key={id} href={'/studio?catalogue=' + encodeURIComponent(id)} prefetch={false}
          className="group min-w-0 overflow-hidden rounded-xl border border-[#E8DFD2] bg-[#FFFDFA] transition-colors hover:border-[#B49A70]">
          <div className="relative grid aspect-[4/3] place-items-center overflow-hidden bg-[#E8DFD2]">
            <span aria-hidden="true" className="text-sm">Preview unavailable</span>
            <DesignImage src={catalogueImage(id, true)} alt=""
              className="absolute inset-0 h-full w-full bg-[#F8F5EF] object-cover motion-safe:transition-transform motion-safe:duration-500 motion-safe:group-hover:scale-105"/>
          </div>
          <div className="flex items-center justify-between gap-2 px-4 py-3">
            <h2 className="m-0 min-w-0 break-words text-base font-medium">{name}</h2>
            <ArrowUpRight size={18} className="text-[#887045]"/>
          </div>
        </Link>
      ))}
    </section>
  );
}
