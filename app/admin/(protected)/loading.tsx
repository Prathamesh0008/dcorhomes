import Container from '@/components/ui/Container';
import { RowsSkeleton } from '@/components/admin/AdminSkeleton';

export default function Loading() {
  return <Container fluid className="py-10"><RowsSkeleton label="Loading administration section"/></Container>;
}
