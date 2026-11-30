import Container from '@/components/ui/Container';
import { RowsSkeleton } from '@/components/admin/AdminSkeleton';

export default function Loading() {
  return <Container fluid className="py-14 md:py-24">
    <h1 className="mb-6 text-[38px] font-medium">Change your password</h1>
    <div className="max-w-lg"><RowsSkeleton label="Loading password form"/></div>
  </Container>;
}
