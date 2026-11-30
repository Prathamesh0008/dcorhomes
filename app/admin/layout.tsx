import type { ReactNode } from "react";
import AdminHeader from "@/components/admin/AdminHeader";
import AdminPageRestore from "@/components/admin/AdminPageRestore";
import { accountAuthState } from "@/lib/server/account-session";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const state = await accountAuthState(true);

  return (
    <div className="flex min-h-screen w-full flex-col">
      <AdminPageRestore />
      <AdminHeader signedIn={state.status === "authenticated"} />
      <main className="flex min-w-0 flex-1 flex-col">{children}</main>
    </div>
  );
}
