import AuthPage from '@/components/account/AuthPage';
import { redirect } from 'next/navigation';
import { accountAuthState } from '@/lib/server/account-session';
export const metadata = { title: 'Administrator sign in.', robots: { index: false, follow: false } };
export default async function Page({ searchParams }: { searchParams: Promise<{ returnTo?: string }> }) {
  const requested = (await searchParams).returnTo;
  const returnTo = requested === 'studio' || requested === 'designs' ? requested : undefined;
  const state = await accountAuthState(true);
  const destination = returnTo === 'studio' ? '/studio?resumeCatalogue=1' : returnTo === 'designs' ? '/designs' : '/admin';
  if (state.status === 'authenticated') redirect(state.account.user.mustChangePassword ? '/admin/change-password' : destination);
  return <AuthPage mode="login" returnTo={returnTo} title="Welcome back." description="Private access for authorized Dcorhome administrators." notice={state.status === 'unavailable' ? 'Authentication is temporarily unavailable. Please try again later.' : undefined}/>;
}
