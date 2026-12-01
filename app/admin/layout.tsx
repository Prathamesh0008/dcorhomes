
import type { ReactNode } from "react";

import AdminHeader from "@/components/admin/AdminHeader";
import AdminPageRestore from "@/components/admin/AdminPageRestore";
import { accountAuthState } from "@/lib/server/account-session";

export default async function AdminLayout({
  children,
}: {
  children: ReactNode;
}) {

  const state = await accountAuthState(true);

  const signedIn = state.status === "authenticated";

  const showSidebarLayout =
    state.status === "authenticated" &&
    state.account.user.role === "admin" &&
    !state.account.user.mustChangePassword;

  return (
    <div className="flex min-h-dvh w-full min-w-0 flex-col bg-[#F5F6F2]">

      <AdminPageRestore />

      {!showSidebarLayout && (
        <AdminHeader signedIn={signedIn} />
      )}

      <main className="flex w-full min-w-0 flex-1 flex-col">
        {children}
      </main>

    </div>
  );
}
