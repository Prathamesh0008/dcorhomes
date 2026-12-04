"use client";

import { useId } from 'react';
import Link from 'next/link';
import { Check } from 'lucide-react';
import { CurtainDisplayId, DesignImage, dialogClass, primary, secondary, useCatalogueDialog } from './controls';

export type SavedDesignPreview = { name: string; displayId: string; image?: string };
export const designSavedMessage = 'Your curtain design has been saved successfully.';

export default function DesignSaveConfirmation({ item, close, message = designSavedMessage, savedDesigns = true, titleText = 'Design saved', catalogueHref, viewCatalogue, notice, followUp }: {
  item: SavedDesignPreview;
  close: () => void;
  message?: string;
  savedDesigns?: boolean;
  titleText?: string;
  catalogueHref?: string;
  viewCatalogue?: () => void;
  notice?: string;
  followUp?: { label: string; action: () => void; disabled?: boolean };
}) {
  const ref = useCatalogueDialog();
  const title = useId();
  const description = useId();
  return <dialog ref={ref} aria-labelledby={title} aria-describedby={description} className={dialogClass + ' sm:max-w-sm'}
    onCancel={event => { event.preventDefault(); close(); }}>
    <div className="space-y-4 p-5 sm:p-6">
      <div className="flex items-center gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#E8F0E3] text-[#34563E]"><Check size={20} aria-hidden="true"/></span>
        <h2 id={title} className="m-0 text-lg font-medium">{titleText}</h2>
      </div>
      <p id={description} className="text-sm">{message}</p>
      {notice && <p role="status" className="text-sm font-medium">{notice}</p>}
      <div className="overflow-hidden rounded-lg border border-[#DFE4DA] bg-[#F5F6F2]">
        {item.image && <DesignImage src={item.image} alt={item.name} className="aspect-[16/10] w-full bg-white object-contain"/>}
        <div className="p-3">
          <h3 className="m-0 break-words font-medium">{item.name}</h3>
          <CurtainDisplayId value={item.displayId}/>
        </div>
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        {followUp
          ? <button type="button" className={secondary} disabled={followUp.disabled} onClick={followUp.action}>{followUp.label}</button>
          : <button type="button" autoFocus className={secondary} onClick={close}>Done</button>}
        {viewCatalogue && <button type="button" autoFocus={!!followUp} className={primary} onClick={viewCatalogue}>View Catalogue</button>}
        {catalogueHref && <Link href={catalogueHref} className={primary} onClick={close}>View Catalogue</Link>}
        {savedDesigns && <Link href="/designs" className={primary} onClick={close}>View Saved Designs</Link>}
      </div>
    </div>
  </dialog>;
}
