import { redirect } from 'next/navigation';
import Container from '@/components/ui/Container';
import ChangePassword from '@/components/account/ChangePassword';
import { accountSession } from '@/lib/server/account-session';
export const metadata = { title: 'Change password', robots: { index: false, follow: false } };
export default async function Page() {
  const account = await accountSession(true);
  if (!account) redirect('/login');
  if (account.user.role === 'admin') redirect('/admin/change-password');
  return <Container fluid className="py-14 md:py-24"><h1 className="mb-6 text-[38px] font-medium">Change your password</h1>{account.user.mustChangePassword && <p className="mb-8 max-w-lg text-muted">Update your password to continue to your account.</p>}<ChangePassword userId={account.user.userId} name={account.user.name} email={account.user.email} role="user"/></Container>;
}
