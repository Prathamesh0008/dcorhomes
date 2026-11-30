import Container from '@/components/ui/Container';
import UserManagement from '@/components/account/UserManagement';
export const metadata = { title: 'Manage users', robots: { index: false, follow: false } };
export default function Page() {
  return <Container fluid className="py-8 md:py-12"><UserManagement/></Container>;
}
