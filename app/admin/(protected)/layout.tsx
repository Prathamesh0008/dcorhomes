
import { pageMetadata } from "@/lib/seo";
import { accountSession } from "@/lib/server/account-session";
import { redirect, notFound } from "next/navigation";

import AdminNavigation from "@/components/admin/AdminNavigation";
import { AdminDataProvider } from "@/components/admin/AdminData";

export const metadata = {
  ...pageMetadata(
    "Atelier administration",
    "Protected Dcorhome administration.",
    "/admin"
  ),
  robots: {
    index: false,
    follow: false,
  },
};

export default async function Layout({
  children,
}: {
  children: React.ReactNode;
}) {

  const account = await accountSession(true);

  // Existing authentication — unchanged
  if (!account) redirect("/admin/login");

  if (account.user.mustChangePassword) {
    redirect("/admin/change-password");
  }

  if (account.user.role !== "admin") {
    notFound();
  }

  return (
    <AdminDataProvider
      key={account.user.id}
      currentUserId={account.user.id}
    >

      <div
        className="mx-auto flex min-h-dvh w-full min-w-0 max-w-[1440px] flex-col bg-[#F5F6F2] text-[#20372E]
          lg:flex-row lg:items-start
          xl:my-4 xl:min-h-[calc(100dvh-2rem)] xl:w-[calc(100%-2rem)] xl:rounded-xl xl:border xl:border-[#DFE4DA] xl:shadow-sm
          xl:[&>#admin-sidebar]:top-[calc(1rem+1px)] xl:[&>#admin-sidebar]:h-[calc(100dvh-2rem-2px)] xl:[&>#admin-sidebar]:rounded-l-xl"
        style={{ fontFamily: "'Manrope', sans-serif" }}
      >

        {/* Vertical Left Sidebar */}
        <AdminNavigation />

        {/* Main Admin Content */}
        <div className="min-w-0 flex-1">

          {/* Desktop Workspace Header */}
          <header className="hidden min-h-16 items-center justify-between border-b border-[#DFE4DA] bg-white px-6 lg:flex xl:rounded-tr-xl">

            <div>
              <p className="m-0 text-sm font-semibold text-[#20372E]">
                Dcorhome Administration
              </p>
            </div>

            <span className="rounded-md bg-[#E8F0E3] px-3 py-1.5 text-xs font-medium text-[#34563E]">
              Administrator
            </span>

          </header>

          {/* Selected Admin Page */}
          <div className="w-full min-w-0 overflow-x-auto px-4 py-5 sm:px-6 lg:px-7 lg:py-6">
            {children}
          </div>

        </div>

      </div>

    </AdminDataProvider>
  );
}
