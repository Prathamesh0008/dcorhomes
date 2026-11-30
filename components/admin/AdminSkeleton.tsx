export function StatSkeleton() {
  return <span className="my-1 inline-block h-6 w-12 rounded bg-[#E9EDE6] motion-safe:animate-pulse" aria-hidden="true"/>;
}

export function RowsSkeleton({ label }: { label: string }) {
  return <div role="status" className="space-y-3 rounded-xl border border-[#DFE4DA] bg-white p-5">
    <span className="sr-only">{label}</span>
    {[0, 1, 2].map(row => <div key={row} aria-hidden="true" className="h-9 rounded-md bg-[#F1F3EE] motion-safe:animate-pulse"/>)}
  </div>;
}

export function CardsSkeleton({ label }: { label: string }) {
  return <div role="status" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
    <span className="sr-only">{label}</span>
    {[0, 1, 2].map(card => <div key={card} aria-hidden="true" className="overflow-hidden rounded-xl border border-[#DFE4DA] bg-white motion-safe:animate-pulse">
      <div className="aspect-[4/3] bg-[#E9EDE6]"/>
      <div className="space-y-3 p-4">
        <div className="h-4 w-2/3 rounded bg-[#E9EDE6]"/>
        <div className="h-3 w-1/3 rounded bg-[#F1F3EE]"/>
      </div>
    </div>)}
  </div>;
}
