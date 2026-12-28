
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { ObjectId } from 'mongodb';
import { mongoDatabase } from '@/lib/server/mongodb';
import { logDatabaseFailure } from '@/lib/server/database-diagnostics';
import AccountEnquiries from '@/components/account/AccountEnquiries';
import {
  UserRound,
  Mail,
  Bookmark,
  Globe,
  ArrowUpRight,
} from 'lucide-react';

import Container from '@/components/ui/Container';
import AccountSavedDesigns from '@/components/account/AccountSavedDesigns';
import { Logout } from '@/components/account/AccountActions';
import { accountSession } from '@/lib/server/account-session';

export const metadata = {
  robots: { index: false, follow: false },
};

async function accountPhone(id: string) {
  try {
    const profile = await (await mongoDatabase()).collection('users').findOne(
      { _id: new ObjectId(id) }, { projection: { phone: 1, phoneNumber: 1, mobile: 1 } },
    );
    return [profile?.phone, profile?.phoneNumber, profile?.mobile]
      .find(value => typeof value === 'string' && value.trim())?.trim();
  } catch (error) {
    logDatabaseFailure('account_phone', error);
    return undefined;
  }
}

export default async function Page() {
  const account = await accountSession(true);

  if (!account) redirect('/login');

  if (account.user.role === 'admin') {
    redirect(
      account.user.mustChangePassword
        ? '/admin/change-password'
        : '/admin'
    );
  }

  if (account.user.mustChangePassword) {
    redirect('/account/change-password');
  }

  const phone = await accountPhone(account.user.id);
  const email = account.user.email.endsWith('@members.invalid') ? '' : account.user.email;

  return (
    <div className="min-h-screen bg-[#F8F5EF] text-[#302119]">
      <Container fluid className="py-10 md:py-16">
        <div className="mx-auto max-w-7xl">

          {/* Welcome Section */}
          <div className="relative mb-10 overflow-hidden rounded-2xl border border-[#D4DFD3] bg-gradient-to-r from-[#E5ECE2] to-[#ACBDAF] px-6 py-10 md:px-12 md:py-14">

            <div className="relative z-10">
              <p className="mb-4 text-xs font-semibold uppercase tracking-[0.25em] text-[#526B59]">
                Your DcorHome
              </p>

              <div className="mb-5 h-[2px] w-14 bg-[#B49A70]" />

              <h1 className="m-0 break-words text-3xl font-medium text-[#244536] md:text-5xl">
                Welcome, {account.user.name}
              </h1>

              <p className="mt-4 max-w-xl text-base leading-relaxed text-[#405747]">
                Manage your account, enquiries and saved
                curtain designs in one place.
              </p>
            </div>

            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-16 -top-24 h-72 w-72 rounded-full border border-white/30"
            />

            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-32 right-20 h-72 w-72 rounded-full border border-white/30"
            />
          </div>

          {/* Dashboard Navigation */}
          <div className="mb-12 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">

            {/* Account Details Card */}
            <a
              href="#account-details"
              className="group rounded-xl border border-[#D8E2D6] bg-[#E5ECE2] p-6 transition-all duration-300 hover:-translate-y-1 hover:border-[#ACBDAF] hover:shadow-lg"
            >
              <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-xl bg-[#F8FAF6]">
                <UserRound
                  size={26}
                  className="text-[#244536]"
                />
              </div>

              <h2 className="text-lg font-semibold text-[#244536]">
                Account Details
              </h2>

              <p className="mt-2 text-sm leading-relaxed text-[#526557]">
                View your personal information.
              </p>
            </a>

            {/* My Enquiries Card */}
            <a
              href="#my-enquiries"
              className="group rounded-xl border border-[#DED2C1] bg-[#E8DFD2] p-6 transition-all duration-300 hover:-translate-y-1 hover:border-[#B49A70] hover:shadow-lg"
            >
              <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-xl bg-[#FAF7F0]">
                <Mail
                  size={26}
                  className="text-[#806A49]"
                />
              </div>

              <h2 className="text-lg font-semibold text-[#51412E]">
                My Enquiries
              </h2>

              <p className="mt-2 text-sm leading-relaxed text-[#71634F]">
                View your curtain and fabric enquiries.
              </p>
            </a>

            {/* Saved Designs Card */}
            <a
              href="#saved-designs"
              className="group rounded-xl border border-[#C4D1C5] bg-[#D6E1D6] p-6 transition-all duration-300 hover:-translate-y-1 hover:border-[#ACBDAF] hover:shadow-lg"
            >
              <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-xl bg-[#F4F7F2]">
                <Bookmark
                  size={26}
                  className="text-[#244536]"
                />
              </div>

              <h2 className="text-lg font-semibold text-[#244536]">
                Saved Designs
              </h2>

              <p className="mt-2 text-sm leading-relaxed text-[#526557]">
                Explore your saved curtain designs.
              </p>
            </a>

            {/* Explore Website Card */}
            <Link
              href="/"
              className="group rounded-xl border border-[#244536] bg-[#244536] p-6 transition-all duration-300 hover:-translate-y-1 hover:bg-[#193B2B] hover:shadow-lg"
            >
              <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-xl bg-white/10">
                <Globe
                  size={26}
                  className="text-[#E8DFD2]"
                />
              </div>

              <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
                Explore Website

                <ArrowUpRight
                  size={17}
                  className="text-[#D8C5A5] transition-transform group-hover:-translate-y-1 group-hover:translate-x-1"
                />
              </h2>

              <p className="mt-2 text-sm leading-relaxed text-[#D5E0D5]">
                Discover our latest collections.
              </p>
            </Link>

          </div>

          {/* Account Details */}
          <section
            id="account-details"
            className="mb-10 scroll-mt-28 rounded-xl border border-[#E1D8CB] bg-[#FFFDFA] p-6 md:p-8"
          >
            <div className="mb-7 flex items-center gap-4">

              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#E5ECE2]">
                <UserRound
                  size={23}
                  className="text-[#244536]"
                />
              </div>

              <div>
                <h2 className="m-0 text-2xl font-semibold text-[#244536]">
                  Account Details
                </h2>

                <p className="mt-1 text-sm text-[#746D62]">
                  Your personal account information
                </p>
              </div>
            </div>

            <div className="mb-6 h-px bg-[#D8C5A5]" />

            <dl className="m-0 grid gap-5 md:grid-cols-2">
              {Object.entries({
                'Full Name': account.user.name,
                Email: email || 'Not provided',
                Phone: phone || 'Not provided',
                'Account Type': 'Customer',
              }).map(([label, value]) => (
                <div key={label} className="min-w-0 rounded-lg border border-[#E9E1D6] bg-[#F8F5EF] p-5">
                  <dt className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#746D62]">{label}</dt>
                  <dd className={label === 'Account Type'
                    ? 'm-0 inline-flex rounded-full bg-[#E5ECE2] px-4 py-1.5 text-sm font-medium text-[#244536]'
                    : 'm-0 break-words text-lg font-medium text-[#302119]'}>{value}</dd>
                </div>
              ))}
            </dl>
          </section>

          {/* My Enquiries */}
          <section
            id="my-enquiries"
            className="mb-10 scroll-mt-28 rounded-xl border border-[#E1D8CB] bg-[#FFFDFA] p-6 md:p-8"
          >
            <div className="mb-7 flex items-center gap-4">

              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#E8DFD2]">
                <Mail
                  size={23}
                  className="text-[#806A49]"
                />
              </div>

              <div>
                <h2 className="m-0 text-2xl font-semibold text-[#244536]">
                  My Enquiries
                </h2>

                <p className="mt-1 text-sm text-[#746D62]">
                  Your curtain and fabric enquiries
                </p>
              </div>

            </div>

            <div className="mb-6 h-px bg-[#D8C5A5]" />

            <AccountEnquiries userId={account.user.id} />
            <div className="text-center">
              <Link
                href="/designs"
                className="mt-6 inline-flex items-center gap-2 rounded-lg bg-[#244536] px-6 py-3 text-sm font-medium text-white transition hover:bg-[#193B2B]"
              >
                Explore Designs
                <ArrowUpRight size={16} />
              </Link>
            </div>
          </section>

          {/* Saved Curtain Designs */}
          <section
            id="saved-designs"
            className="mb-12 scroll-mt-28 rounded-xl border border-[#D4DFD3] bg-[#F4F7F2] p-6 md:p-8"
          >
            <div className="mb-6 h-[2px] w-14 bg-[#B49A70]" />

            <AccountSavedDesigns
              owner={account.user.id}
            />
          </section>

          {/* Logout */}
          <div className="flex flex-wrap items-center justify-between gap-5 rounded-xl border border-[#DED2C1] bg-[#E8DFD2] p-6 md:px-8">

            <div>
              <h2 className="mb-1 text-lg font-semibold text-[#51412E]">
                Sign Out
              </h2>

              <p className="text-sm text-[#71634F]">
                Sign out of your DcorHome account.
              </p>
            </div>

            <div className="rounded-lg bg-[#244536] px-5 py-3 text-white transition hover:bg-[#193B2B]">
              <Logout redirectTo="/login" />
            </div>

          </div>

        </div>
      </Container>
    </div>
  );
}
