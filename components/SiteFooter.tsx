
import Link from 'next/link';

import {
  ArrowUpRight,
  Facebook,
  Instagram,
  Youtube,
  Mail,
} from 'lucide-react';

import Container from '@/components/ui/Container';
import { homeCategories } from '@/lib/homepage';
import { fabrics } from '@/lib/curtains/manual-config';
import { fabricCategories } from '@/lib/curtains/categories';
import { Brand } from './SiteHeader';
import OfficeDetails from '@/components/editorial/OfficeDetails';

const footerDirectionsUrl = 'https://www.google.com/maps/place/Nova+TechScience/@19.0450063,73.0001283,16z/data=!3m1!5s0x3be7c3e40b26967d:0x51055382b15c6d89!4m10!1m2!2m1!1sOffice+no-2,+1st+Floor,+Wadhwa+PBR,+Sector+4,+Palm+Beach+Rd,+above+The+Bread+Bar,+Nerul+West,+Nerul,+Navi+Mumbai,+Maharashtra+400706.!3m6!1s0x3be7c3401281973b:0xde08d0743866654b!8m2!3d19.0450063!4d73.0096555!15sCoUBT2ZmaWNlIG5vLTIsIDFzdCBGbG9vciwgV2FkaHdhIFBCUiwgU2VjdG9yIDQsIFBhbG0gQmVhY2ggUmQsIGFib3ZlIFRoZSBCcmVhZCBCYXIsIE5lcnVsIFdlc3QsIE5lcnVsLCBOYXZpIE11bWJhaSwgTWFoYXJhc2h0cmEgNDAwNzA2LpIBFnBoYXJtYWNldXRpY2FsX2NvbXBhbnngAQA!16s%2Fg%2F11mm8hr0lw?entry=ttu&g_ep=EgoyMDI2MTIxNi4wIKXMDSoASAFQAw%3D%3D';

/* X / Twitter Icon */
function XIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.64 7.584H.47l8.6-9.835L0 1.154h7.594l5.243 6.932 6.064-6.933zm-1.29 19.492h2.039L6.488 3.24H4.3z" />
    </svg>
  );
}

/* Pinterest Icon */
function PinterestIcon() {
  return (
    <svg
      width="19"
      height="19"
      viewBox="0 0 24 24"
      fill="currentColor"
      className="group-hover:text-[#E60023]"
      aria-hidden="true"
    >
      <path d="M12 0a12 12 0 0 0-4.37 23.18c-.06-.95-.01-2.1.24-3.13l1.55-6.55s-.39-.79-.39-1.96c0-1.84 1.07-3.22 2.4-3.22 1.13 0 1.68.85 1.68 1.87 0 1.14-.73 2.84-1.1 4.42-.31 1.32.66 2.4 1.96 2.4 2.35 0 4.16-2.48 4.16-6.06 0-3.17-2.28-5.39-5.54-5.39-3.77 0-5.99 2.83-5.99 5.76 0 1.14.44 2.36.99 3.02.11.13.12.25.09.39l-.37 1.51c-.06.24-.19.29-.44.17-1.65-.77-2.68-3.18-2.68-5.12 0-4.17 3.03-8 8.74-8 4.59 0 8.15 3.27 8.15 7.64 0 4.56-2.88 8.23-6.87 8.23-1.34 0-2.6-.7-3.04-1.52l-.83 3.13c-.3 1.15-1.1 2.59-1.64 3.47A12 12 0 1 0 12 0z" />
    </svg>
  );
}

const socialLinks = [
  { name: 'X', href: 'https://x.com/dcorhome', Icon: XIcon },
  // { name: 'YouTube', href: '', Icon: () => <Youtube className="group-hover:text-[#FF0000]" /> },
  
  {
    name: 'Facebook',
    href: 'https://www.facebook.com/profile.php?id=61595957318613',
    Icon: () => (
      <Facebook className="group-hover:fill-current group-hover:text-[#0866FF] group-focus-visible:fill-current group-focus-visible:text-[#0866FF]" />
    ),
  },
  {
    name: 'Instagram',
    href: 'https://www.instagram.com/_dcorhome_/',
    Icon: () => (
      <Instagram className="group-hover:[stroke:url(#footer-instagram)] group-focus-visible:[stroke:url(#footer-instagram)]">
        <defs>
          <linearGradient id="footer-instagram" x1="0%" y1="100%" x2="100%" y2="0%" gradientUnits="userSpaceOnUse">
            <stop stopColor="#FFDC80" />
            <stop offset="30%" stopColor="#F77737" />
            <stop offset="60%" stopColor="#E1306C" />
            <stop offset="100%" stopColor="#833AB4" />
          </linearGradient>
        </defs>
      </Instagram>
    ),
  },
  // { name: 'Pinterest', href: '', Icon: PinterestIcon },
];

const socialClass =
  'group inline-flex size-10 shrink-0 cursor-pointer items-center justify-center text-white';
const footerHeading =
  'mb-4 text-[13px] font-semibold uppercase tracking-[1.8px] text-[#C4AC89]';

const footerLink = 
  'text-[14px] leading-6 text-[#D2D9CB] transition-colors duration-200 hover:text-white';

export default function SiteFooter({
  signedIn = false,
}: {
  signedIn?: boolean;
}) {
  const shortcuts = homeCategories(
    fabrics,
    fabricCategories
  );

  const exploreLinks = [
    ['/about', 'About Us'],
    ['/contact', 'Contact Us'],
    // ...(signedIn
    //   ? [['/account', 'My Account']]
    //   : 
    //   [['/login', 'Login']]),
    ['/collections', 'The fabric library'],
    ['/studio', 'Design your curtains'],
    ['/measure', 'Size Guide'],
    // ['/inspiration', 'Inspiration'],
    ['/designs', 'Your saved designs'],
  ];

  return (
    <footer
      className="w-full border-t border-solid border-[#FFFFFF20] bg-[#1b2c23] text-paper"
      style={{ fontFamily: "'Manrope', sans-serif" }}
    >
      <Container className="grid grid-cols-2 items-start gap-x-6 gap-y-8 py-8 md:py-10 lg:grid-cols-[1.25fr_1fr_1fr_1.35fr] lg:gap-x-8 xl:gap-x-12">

        {/* Column 1 — Brand and Social Icons */}
        <div className="col-span-2 min-w-0 lg:col-span-1">

          <Brand light />

          <p className="mb-5 mt-4 max-w-[280px] text-[19px] font-medium leading-[1.5] tracking-[-0.3px] text-[#CBD2C1]">
            Curtains, considered.
            <br />
            A home, beautifully yours.
          </p>

          {/* Social Media Icons */}
          <div
            className="flex flex-wrap items-center gap-2.5"
            aria-label="Social media"
          >
            {socialLinks.map(({ name, href, Icon }) =>
              href ? (
                <a
                  key={name}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Dcorhome on ${name}`}
                  className={`${socialClass} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white`}
                >
                  <Icon />
                </a>
              ) : (
                <span
                  key={name}
                  aria-label={`${name} — coming soon`}
                  className={socialClass}
                >
                  <Icon />
                </span>
              )
            )}
          </div>

        </div>

        {/* Column 2 — Explore */}
        <nav
          aria-label="Footer explore"
          className="min-w-0"
        >
          <h2 className={footerHeading}>
            Explore
          </h2>

          <div className="flex flex-col items-start gap-y-2.5">
            {exploreLinks.map(([href, label]) => (
              <Link
                key={href}
                href={href}
                className={footerLink}
              >
                {label}
              </Link>
            ))}
          </div>
        </nav>

        {/* Column 3 — Curtain Collections */}
        <nav
          aria-label="Footer curtain categories"
          className="min-w-0"
        >
          <h2 className={footerHeading}>
            Curtain Collections
          </h2>

          <div className="flex flex-col items-start gap-y-2.5">
            {shortcuts.slice(0, 6).map(item => (
              <Link
                key={item.id}
                href={item.href}
                className={footerLink}
              >
                {item.name}
              </Link>
            ))}
          </div>
        </nav>

        {/* Column 4 — Contact Information */}
        <div className="col-span-2 min-w-0 lg:col-span-1">

          <h2 className={footerHeading}>
            Contact
          </h2>

          <p className="mb-4 max-w-[330px] text-[14px] leading-6 text-[#BFCCB8]">
            A fabric sample, a room in progress,
            or the details of your window.
            Let&apos;s talk curtains.
          </p>

          {/* Email */}
          <a
            href="mailto:sales@dcorhome.com"
            className="mb-3 flex items-center gap-2.5 break-all text-[14px] text-[#D2D9CB] transition-colors hover:text-white"
          >
            <Mail
              size={17}
              strokeWidth={1.6}
              className="text-[#C4AC89]"
            />

            sales@dcorhome.com
          </a>

          {/* Existing Office Address and Directions */}
          <div className="my-3 text-[14px] [&_p]:mb-2 [&_a]:mt-2 [&_a]:min-h-0 [&_a]:border-transparent">
            <OfficeDetails compact directionsUrl={footerDirectionsUrl} />
          </div>

          {/* Contact Button */}
          <Link
            href="/contact"
            className="mt-2 inline-flex min-h-11 items-center justify-center gap-3 rounded-full bg-white px-6 py-2.5 text-[13px] font-semibold uppercase text-[#1B2C23] transition-colors duration-200 hover:bg-[#C4AC89]"
          >
            Contact Us

            <ArrowUpRight
              size={16}
              strokeWidth={1.7}
            />
          </Link>

          {/* Help Links */}
          {/* <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2">

            <Link
              href="/how-it-works"
              className="text-[13px] text-[#D2D9CB] hover:text-white"
            >
              How it works
            </Link>

          </div> */}

        </div>

      </Container>

      {/* Bottom Footer */}
      <Container className="flex flex-col items-center justify-between gap-x-5 gap-y-3 border-t border-solid border-[#FFFFFF20] py-4 text-center text-[12px] leading-6 text-[#B3BFA8] sm:flex-row sm:text-left">

        <span>
          © DCORHOME {new Date().getFullYear()}.
          All rights reserved.
        </span>

        <nav
          aria-label="Legal"
          className="flex flex-wrap items-center justify-center gap-6"
        >

          <Link
            href="/privacy"
            className="transition-colors hover:text-white"
          >
            Privacy
          </Link>

          <Link
            href="/terms"
            className="transition-colors hover:text-white"
          >
            Terms
          </Link>

        </nav>

      </Container>

    </footer>
  );
}
