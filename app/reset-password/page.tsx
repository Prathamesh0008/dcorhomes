import AuthPage from '@/components/account/AuthPage';

export const metadata = { title: 'Reset your password', robots: { index: false, follow: false } };

export default async function Page({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return <AuthPage mode="reset-password" resetToken={token} title="Choose a new password." description="Use the single-use link approved by your administrator to set a new password." />;
}
