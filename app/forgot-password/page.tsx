import AuthPage from '@/components/account/AuthPage';

export const metadata = { title: 'Request password reset approval', robots: { index: false, follow: false } };

export default function Page() {
  return <AuthPage mode="forgot-password" title="Request a reset." description="Submit your registered email address. An administrator will review and approve the request before a reset link is sent." />;
}
