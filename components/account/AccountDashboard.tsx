'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import {
  ArrowRight, ArrowUpRight, Bookmark, ChevronDown, Globe,
  LayoutGrid, Mail, UserRound,
} from 'lucide-react';
import { Logout } from './AccountActions';

const sections = [
  { label: 'Overview', icon: LayoutGrid },
  { label: 'My Profile', icon: UserRound },
  { label: 'My Enquiries', icon: Mail },
  { label: 'Saved Designs', icon: Bookmark },
] as const;
type Section = typeof sections[number]['label'];
type Props = {
  name: string;
  email: string;
  phone?: string;
  enquiryCount?: number;
  designCount?: number;
  enquiries: ReactNode;
  designs: ReactNode;
};

export default function AccountDashboard({
  name, email, phone, enquiryCount, designCount, enquiries, designs,
}: Props) {
  const [section, setSection] = useState<Section>('Overview');
  const [expanded, setExpanded] = useState(false);
  const words = name.trim().split(/\s+/);
  const initials = (words[0].charAt(0) + (words.length > 1 ? words[words.length - 1].charAt(0) : '')).toUpperCase();
  const overview = section === 'Overview';

  function select(next: Section) {
    setSection(next);
    setExpanded(false);
  }

  return (
    <div className="mx-auto grid max-w-7xl items-start gap-5 lg:grid-cols-[248px_minmax(0,1fr)] lg:gap-7">
      <aside className="min-w-0 rounded-2xl bg-[#E8DFD2] p-4 lg:sticky lg:top-28 lg:p-5">
        <div className="flex items-center gap-3 lg:flex-col lg:py-3 lg:text-center">
          <div aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-full border-2 border-[#F8F5EF] bg-[#244536] font-serif text-2xl font-semibold text-[#F8F5EF] ring-1 ring-[#B49A70] lg:size-16 lg:text-3xl">
            {initials}
          </div>
          <div className="min-w-0">
            <p className="m-0 break-words text-base font-semibold">{name}</p>
            <p className="m-0 mt-1 text-xs text-[#655C4D]">Customer account</p>
          </div>
          <button type="button" aria-expanded={expanded} aria-controls="account-menu" onClick={() => setExpanded(!expanded)}
            className="ml-auto inline-flex min-h-11 items-center gap-1 rounded-lg bg-[#F8F5EF] px-3 text-sm text-[#244536] lg:hidden">
            Menu <ChevronDown size={15} className={expanded ? 'rotate-180' : ''}/>
          </button>
        </div>
        <nav id="account-menu" aria-label="My account" className={`${expanded ? 'flex' : 'hidden'} mt-4 flex-col gap-1 border-t border-[#B49A70]/40 pt-4 lg:flex`}>
          {sections.map(({ label, icon: Icon }) => (
            <button key={label} type="button" aria-current={section === label ? 'page' : undefined} onClick={() => select(label)}
              className={`flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors ${section === label ? 'bg-[#244536] text-[#F8F5EF]' : 'bg-transparent text-[#244536] hover:bg-[#F8F5EF]/70'}`}>
              <Icon size={18} strokeWidth={1.6}/>{label}
            </button>
          ))}
          <Link href="/" className="flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium hover:bg-[#F8F5EF]/70">
            <Globe size={18} strokeWidth={1.6}/>Explore Website<ArrowUpRight size={14} className="ml-auto"/>
          </Link>
          <div className="mt-5 border-t border-[#B49A70]/40 pt-3 [&_button]:justify-start [&_button]:border-0 [&_button]:text-[#244536] [&_button:hover]:bg-[#F8F5EF]/70">
            <Logout redirectTo="/login"/>
          </div>
        </nav>
      </aside>

      <div className="grid min-w-0 gap-4 md:gap-5">
        <header className="relative isolate overflow-hidden rounded-2xl bg-[#E5ECE2] px-5 py-6 sm:px-8 sm:py-7">
          <img src="/images/sheer-window-640.webp" alt="" className="absolute inset-y-0 right-0 -z-20 h-full w-2/5 object-cover sm:w-1/2"/>
          <div className="absolute inset-0 -z-10 bg-gradient-to-r from-[#E5ECE2] via-[#E5ECE2] via-60% to-transparent sm:via-50%"/>
          <p className="mb-2 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.2em]">
            <span className="h-px w-7 bg-[#B49A70]"/>My Account
          </p>
          <h1 aria-live="polite" className="m-0 w-3/4 break-words font-serif text-3xl font-semibold leading-tight sm:w-2/3 sm:text-[40px]">
            {overview ? 'Welcome, ' + name : section}
          </h1>
        </header>

        {overview && (
          <div className="grid grid-cols-2 gap-3 sm:gap-5">
            {sections.slice(2).map(({ label, icon: Icon }) => (
              <button key={label} type="button" onClick={() => select(label)}
                className="group relative flex flex-col items-start justify-center gap-1 rounded-xl border border-[#E8DFD2] bg-[#FFFDFA] p-4 text-left text-[#244536] transition-colors hover:border-[#B49A70] sm:flex-row sm:items-center sm:justify-start sm:gap-4 sm:px-6">
                <span className={`grid size-9 place-items-center rounded-full sm:size-12 ${label === 'Saved Designs' ? 'bg-[#E8DFD2]' : 'bg-[#E5ECE2]'}`}>
                  <Icon size={19} strokeWidth={1.6}/>
                </span>
                <span className="text-sm font-medium">
                  <span className="block text-2xl font-medium tabular-nums">{(label === 'Saved Designs' ? designCount : enquiryCount) ?? '—'}</span>
                  {label}
                </span>
                <ArrowUpRight size={17} className="absolute right-4 top-4 text-[#887045] group-hover:text-[#244536] sm:static sm:ml-auto"/>
              </button>
            ))}
          </div>
        )}

        {(overview || section === 'My Profile') && (
          <section className="rounded-xl border border-[#E8DFD2] bg-[#FFFDFA] px-5 py-4 sm:px-6">
            <h2 className="m-0 border-b border-[#E8DFD2] pb-3 font-serif text-2xl font-semibold">Account Details</h2>
            <dl className="m-0 grid gap-4 pt-4 sm:grid-cols-2 sm:gap-x-8">
              {Object.entries({ 'Full Name': name, Email: email, Phone: phone, 'Account Type': 'Customer' }).map(([label, value]) => (
                <div key={label} className="min-w-0">
                  <dt className="mb-1 text-[11px] font-medium uppercase tracking-widest text-[#71634F]">{label}</dt>
                  <dd className="m-0 break-words text-[15px] font-medium">{value || 'Not provided'}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}
        {section === 'My Enquiries' && enquiries}
        {section === 'Saved Designs' && designs}

        {(overview || section === 'Saved Designs') && (
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#E8DFD2] px-5 py-4 sm:px-6">
            <h2 className="m-0 font-serif text-2xl font-semibold">Curtain collection</h2>
            <Link href="/designs" className="inline-flex min-h-11 items-center gap-3 rounded-lg bg-[#244536] px-5 text-sm font-medium text-[#F8F5EF] hover:bg-[#193B2B]">
              Explore Designs <ArrowRight size={16}/>
            </Link>
          </section>
        )}
      </div>
    </div>
  );
}
