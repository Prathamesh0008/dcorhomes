import { redirect } from 'next/navigation';
import AccountDashboard from '@/components/account/AccountDashboard';
import { customerEnquiries } from '@/lib/server/enquiry-store';
import { listManualCurtainDesigns } from '@/lib/server/design-catalogue';
import { ObjectId } from 'mongodb';
import { mongoDatabase } from '@/lib/server/mongodb';
import { logDatabaseFailure } from '@/lib/server/database-diagnostics';
import AccountEnquiries from '@/components/account/AccountEnquiries';

import Container from '@/components/ui/Container';
import AccountSavedDesigns from '@/components/account/AccountSavedDesigns';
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

  const { id, name, email } = account.user;
  const [phone, enquiries, designs] = await Promise.all([
    accountPhone(id),
    customerEnquiries(id).catch(error => {
      logDatabaseFailure('account_enquiries', error);
      return null;
    }),
    listManualCurtainDesigns(id).catch(error => {
      logDatabaseFailure('account_manual_designs', error);
      return null;
    }),
  ]);

  return (
    <div className="bg-[#F8F5EF] py-6 text-[#244536] md:py-10">
      <Container>
        <AccountDashboard
          key={id}
          name={name}
          email={email.endsWith('@members.invalid') ? '' : email}
          phone={phone}
          enquiryCount={enquiries?.length}
          designCount={designs?.length}
          enquiries={<AccountEnquiries enquiries={enquiries} />}
          designs={<AccountSavedDesigns designs={designs} />}
        />
      </Container>
    </div>
  );
}
