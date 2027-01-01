"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { navigationLink } from "./NavigationDropdown";

export const mainLinks = [
  { href: "/", label: "Home" },
  { href: "/fabrics", label: "Fabrics" },
  { href: "/blog", label: "Blog" },
];

export const aboutLinks = [
  { href: "/about", label: "About Us" },
  { href: "/contact", label: "Contact Us" },
];

export function routeActive(pathname: string, href: string) {
  return href === "/"
    ? pathname === "/"
    : pathname === href || pathname.startsWith(`${href}/`);
}

export default function DesktopNavigation() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Primary navigation"
      className="hidden min-w-0 flex-1 items-center justify-center gap-4 lg:flex xl:gap-5 min-[1440px]:gap-6"
    >
      {[...mainLinks, ...aboutLinks].map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={routeActive(pathname, item.href) ? "page" : undefined}
          className={`${navigationLink} inline-flex`}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
