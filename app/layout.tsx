import { ShowroomContactProvider } from '@/components/curtains/FabricCatalogueProvider';
import { siteUrl, indexingAllowed } from "@/lib/seo";
import seo from "@/data/site/seo.json";
import type { Metadata } from "next";
import SiteHeader from "@/components/SiteHeader";
import SiteFooter from "@/components/SiteFooter";
import PublicSiteLayout from "@/components/PublicSiteLayout";
import "./globals.css";
// Catalogue queries are scoped to the routes that consume them.
// Preserve the in-progress authentication work's request-time rendering boundary.
export const dynamic='force-dynamic';
export const runtime='nodejs';
const googleVerification = "e6H1v2D3vgGKsIjKCdKQukRrMcckGgqnlU1APzGRZDk";
const additionalVerification = process.env.GOOGLE_SITE_VERIFICATION?.trim();
export const metadata: Metadata = {
  title: {
    default: seo.defaultTitle,
    template: "%s | Dcorhome",
  },
  description:
    seo.description,
  metadataBase: new URL(siteUrl),
  robots: {index:indexingAllowed(),follow:indexingAllowed()},
  verification: additionalVerification && additionalVerification !== googleVerification
    ? { google: additionalVerification }
    : undefined,
  twitter: {card:'summary_large_image',title:seo.defaultTitle,description:seo.description,images:[seo.socialImage]},
  openGraph:{siteName:"Dcorhome",type:"website",title:"Dcorhome curtain design studio",description:"Explore fabrics and visualize a curtain direction in your own room."},
  icons: { icon: "/dcorhome-mark.svg" },
};
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className="scroll-pt-[100px]">
      <head>
        <meta name="google-site-verification" content={googleVerification} />
        <script async src="https://www.googletagmanager.com/gtm.js?id=GTM-567PCR2J" />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              window.dataLayer = window.dataLayer || [];
              function gtag(){dataLayer.push(arguments);}
              gtag('js', new Date());
            `,
          }}
        />
      </head>
      <body>
        <ShowroomContactProvider whatsappNumber={process.env.DCORHOME_WHATSAPP_NUMBER}>
          <PublicSiteLayout header={<SiteHeader />} footer={<SiteFooter />}>
            {children}
          </PublicSiteLayout>
        </ShowroomContactProvider>
      </body>
    </html>
  );
}
