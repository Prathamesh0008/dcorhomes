"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  KeyRound,
  Layers3,
  LayoutDashboard,
  Mail,
  Newspaper,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  PanelsTopLeft,
  Users,
  X,
} from "lucide-react";
import { Logout } from "@/components/account/AccountActions";

const links = [
  ["/admin", "Overview", LayoutDashboard],
  ["/admin/fabrics", "Fabrics", Layers3],
  ["/admin/designs", "Curtain Designs", PanelsTopLeft],
  ["/admin/blogs", "Manage Blogs", Newspaper],
  ["/admin/enquiries", "Enquiries", Mail],
  ["/admin/users", "Administrators", Users],
  ["/admin/change-password", "Change password", KeyRound],
] as const;

export default function AdminNavigation() {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <>
      <header className="flex min-h-16 items-center gap-3 bg-[#1C352C] px-4 text-white lg:hidden">
        <button
          type="button"
          aria-label="Open sidebar"
          aria-controls="admin-sidebar"
          aria-expanded={mobileOpen}
          onClick={() => setMobileOpen(true)}
          className="grid size-11 place-items-center rounded-md hover:bg-white/10"
        >
          <Menu size={22} aria-hidden="true" />
        </button>
        <span className="font-semibold">Admin Panel</span>
      </header>

      {mobileOpen && (
        <div
          aria-hidden="true"
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 z-40 bg-black/40 lg:hidden"
        />
      )}

      <aside
        id="admin-sidebar"
        onKeyDown={(event) => {
          if (event.key === "Escape") setMobileOpen(false);
        }}
        className={`fixed inset-y-0 left-0 z-50 w-64 max-w-[85vw] shrink-0 flex-col overflow-y-auto bg-[#1C352C] text-white lg:sticky lg:top-0 lg:z-auto lg:flex lg:h-dvh ${
          mobileOpen ? "flex" : "hidden"
        } ${collapsed ? "lg:w-16" : "lg:w-64"}`}
      >
        <div className={`relative border-b border-white/10 px-4 py-4 ${collapsed ? "lg:px-2" : ""}`}>
          <div className={collapsed ? "lg:hidden" : ""}>
            <Image
              src="/branding/dcorhome-logo.png"
              alt="DCOR HOME"
              width={2933}
              height={560}
              sizes="180px"
              className="h-auto w-[180px] max-w-[calc(100%-2rem)] object-contain brightness-0 invert lg:max-w-full"
            />
            <h2 className="mb-0 mt-3 text-[26px] font-semibold leading-tight tracking-tight text-white">
              Admin Panel
            </h2>
          </div>

          {collapsed && (
            <div className="hidden justify-center lg:flex">
              <span className="text-xl font-bold text-white">DC</span>
            </div>
          )}

          <button
            type="button"
            aria-label="Close sidebar"
            onClick={() => setMobileOpen(false)}
            className="absolute right-2 top-2 grid size-8 place-items-center rounded-md bg-transparent text-white hover:bg-white/10 lg:hidden"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="hidden justify-end px-3 pt-1 lg:flex">
          <button
            type="button"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!collapsed}
            onClick={() => setCollapsed((previous) => !previous)}
            className="grid size-8 place-items-center rounded-md bg-transparent text-white/70 transition-colors hover:bg-white/10 hover:text-white"
          >
            {collapsed ? <PanelLeftOpen size={18} aria-hidden="true" /> : <PanelLeftClose size={18} aria-hidden="true" />}
          </button>
        </div>

        <nav aria-label="Administration" className={`flex flex-col gap-1 px-3 py-3 ${collapsed ? "lg:px-2" : ""}`}>
          {links.map(([href, label, Icon]) => {
            const active = pathname === href || (href !== "/admin" && pathname.startsWith(`${href}/`));

            return (
              <Link
                key={href}
                href={href}
                prefetch={href === "/admin/change-password" ? null : true}
                aria-current={active ? "page" : undefined}
                aria-label={label}
                title={collapsed ? label : undefined}
                onClick={() => setMobileOpen(false)}
                className={`flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors ${
                  active ? "bg-white/15 text-white" : "text-white/80 hover:bg-white/10 hover:text-white"
                } ${collapsed ? "lg:justify-center lg:px-0" : ""}`}
              >
                <Icon size={18} strokeWidth={1.6} className="shrink-0" aria-hidden="true" />
                <span className={collapsed ? "lg:hidden" : ""}>{label}</span>
              </Link>
            );
          })}
        </nav>

        <div className={`mt-auto border-t border-white/10 px-3 py-3 ${collapsed ? "lg:px-2" : ""}`}>
          <Logout compact={collapsed} />
        </div>
      </aside>
    </>
  );
}
