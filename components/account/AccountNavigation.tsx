"use client";
import Link from 'next/link';
import { UserRound } from 'lucide-react';
import { navigationLink } from '@/components/navigation/NavigationDropdown';
export default function AccountNavigation({ role = null, className = '' }: { role?: 'admin' | 'user' | null; className?: string }) {
  const signedIn = role === 'admin' || role === 'user';
  return <Link href={role === 'admin' ? '/admin' : role === 'user' ? '/account' : '/login'} className={`${navigationLink} inline-flex shrink-0 gap-2 ${className}`}><UserRound size={17} strokeWidth={1.4} aria-hidden="true"/><span>{signedIn ? 'My Account' : 'Login'}</span></Link>;
}
