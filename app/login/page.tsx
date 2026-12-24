import { redirect } from 'next/navigation';
import AuthPage from '@/components/account/AuthPage';
import { accountAuthState } from '@/lib/server/account-session';
export const metadata = { robots: { index: false, follow: false } };
export default async function Page() {
  const state = await accountAuthState(true);
  if (state.status === 'authenticated') {
    const { role, mustChangePassword } = state.account.user;
    redirect(role === 'admin'
      ? mustChangePassword ? '/admin/change-password' : '/admin'
      : mustChangePassword ? '/account/change-password' : '/account');
  }
  return <AuthPage mode="login" title="Welcome back." description="Sign in to your Dcorhome account." notice={state.status === 'unavailable' ? 'Account access is temporarily unavailable. Please try again later.' : undefined}/>;
}
