"use client";

export const adminPageSize = 24;

export function AdminPagination({ page, pages, onChange }: { page: number; pages: number; onChange: (page: number) => void }) {
  if (pages < 2) return null;
  const button = 'min-h-11 rounded-lg border border-[#DFE4DA] bg-white px-4 text-sm disabled:opacity-50';
  return <nav aria-label="Record pages" className="flex items-center justify-between gap-3">
    <button type="button" className={button} disabled={page === 1} onClick={() => onChange(page - 1)}>Previous</button>
    <span className="text-xs text-[#738377]">Page {page} of {pages}</span>
    <button type="button" className={button} disabled={page === pages} onClick={() => onChange(page + 1)}>Next</button>
  </nav>;
}
