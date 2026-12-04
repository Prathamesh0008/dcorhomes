'use client';

import Link from 'next/link';
import { useLiveFabrics } from '@/lib/curtains/use-live-fabrics';

type FabricLink = { id: string; slug: string; name: string; description: string; live?: boolean };

export default function CategoryFabricLinks({ category, records }: { category: string; records: FabricLink[] }) {
  const live = useLiveFabrics<FabricLink[]>(new URLSearchParams({ categoryListing: category }).toString());
  return <ul>{(live ?? records).map(record => <li key={record.id}>
    <Link href={`/collections/${record.slug}${record.live ? '?live=1' : ''}`} className="inline-flex min-h-11 items-center underline">{record.name}</Link>
    <p className="text-muted">{record.description}</p>
  </li>)}</ul>;
}
