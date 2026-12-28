import Link from 'next/link';
import { DesignImage } from '@/components/design-catalogue/controls';
import { catalogueImage } from '@/lib/design-catalogue';
import { listManualCurtainDesigns } from '@/lib/server/design-catalogue';
import { logDatabaseFailure } from '@/lib/server/database-diagnostics';

export default async function AccountSavedDesigns({ owner }: { owner: string }) {
  const designs = await listManualCurtainDesigns(owner).catch(error => {
    logDatabaseFailure('account_manual_designs', error);
    return null;
  });

  return (
    <section aria-labelledby="saved-designs">
      <h2 id="saved-designs" className="mb-6 text-2xl font-medium">Your manual curtain designs</h2>
      {!designs ? (
        <p role="status">Your designs could not be loaded. Please try again later.</p>
      ) : !designs.length ? (
        <p>You haven’t saved any manual curtain designs to this account yet.</p>
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {designs.map(({ id, name }) => (
            <Link key={id} href={'/studio?catalogue=' + encodeURIComponent(id)} prefetch={false}
              className="group min-w-0">
              <div className="relative grid aspect-[4/3] place-items-center overflow-hidden rounded-lg bg-cream">
                <span aria-hidden="true" className="text-sm text-muted">Preview unavailable</span>
                <DesignImage src={catalogueImage(id, true)} alt=""
                  className="absolute inset-0 h-full w-full bg-cream object-contain"/>
              </div>
              <h3 className="mb-0 mt-3 break-words text-base font-medium group-hover:underline">{name}</h3>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
