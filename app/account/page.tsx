import { redirect } from 'next/navigation';
import Container from '@/components/ui/Container';
import AccountSavedDesigns from '@/components/account/AccountSavedDesigns';
import { Logout } from '@/components/account/AccountActions';
import { accountSession } from '@/lib/server/account-session';
export const metadata = { robots: { index: false, follow: false } };
export default async function Page() {
  const account = await accountSession(true);
  if (!account) redirect('/login');
  if (account.user.role === 'admin') {
    redirect(account.user.mustChangePassword ? '/admin/change-password' : '/admin');
  }
  if (account.user.mustChangePassword) redirect('/account/change-password');
  return <Container fluid className="py-14 md:py-24">
    <div className="mb-12 flex flex-wrap items-end justify-between gap-6">
      <div><p className="mb-3 text-xs uppercase tracking-[0.2em] text-muted">Your Dcorhome</p><h1 className="text-4xl font-medium">My Account</h1><p className="mt-3 text-muted">Welcome, {account.user.name}.</p></div>
      <div className="rounded-lg bg-ink p-3"><Logout redirectTo="/login"/></div>
    </div>
    <AccountSavedDesigns/>
  </Container>;
}
