"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

export default function PublicSiteLayout({
  children,
  header,
  footer,
}: {
  children: ReactNode;
  header: ReactNode;
  footer: ReactNode;
}) {
  const pathname = usePathname();
  if (pathname === "/admin" || pathname.startsWith("/admin/")) return children;

  return (
    <>
      {header}
      <main>{children}</main>
      {footer}
    </>
  );
}
