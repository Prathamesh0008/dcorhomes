import { redirect } from 'next/navigation';
import { accountSession } from '@/lib/server/account-session';
import type { ReactNode } from 'react';

export default async function Layout({ children }: { children: ReactNode }) {
  if (!await accountSession(true)) redirect('/admin/login');
  return children;
}
