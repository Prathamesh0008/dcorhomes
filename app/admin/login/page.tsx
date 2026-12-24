import AuthPage from '@/components/account/AuthPage';
import { redirect } from 'next/navigation';
import { accountAuthState } from '@/lib/server/account-session';
export const metadata = { title: 'Administrator sign in.', robots: { index: false, follow: false } };
export default async function Page({ searchParams }: { searchParams: Promise<{ returnTo?: string }> }) {
  const requested = (await searchParams).returnTo;
  const returnTo = requested === 'studio' || requested === 'designs' ? requested : undefined;
  const state = await accountAuthState(true);
  const destination = returnTo === 'studio' ? '/studio?resumeCatalogue=1' : returnTo === 'designs' ? '/designs' : '/admin';
  if (state.status === 'authenticated') {
    if (state.account.user.role === 'user') redirect(state.account.user.mustChangePassword ? '/account/change-password' : '/account');
    redirect(state.account.user.mustChangePassword ? '/admin/change-password' : destination);
  }
  return <AuthPage mode="login" returnTo={returnTo} title="Welcome back." description="Sign in to your Dcorhome account." notice={state.status === 'unavailable' ? 'Authentication is temporarily unavailable. Please try again later.' : undefined}/>;
}
