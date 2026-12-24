
import type { ReactNode } from "react";

import AdminHeader from "@/components/admin/AdminHeader";
import AdminPageRestore from "@/components/admin/AdminPageRestore";
import { Logout } from "@/components/account/AccountActions";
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

      {/* Admin Portal Header */}
      {!showSidebarLayout && <AdminHeader />}

      {/* Main Page Content */}
      <main className="flex w-full min-w-0 flex-1 flex-col">
        {children}
      </main>

      {/* Bottom Logout Button */}
      {signedIn && !showSidebarLayout && (
        <footer className="mt-auto shrink-0 border-t border-white/10 bg-[#1C352C] px-4 py-5">
          <div className="mx-auto w-full max-w-[200px]">
            <Logout />
          </div>
        </footer>
      )}

    </div>
  );
}
