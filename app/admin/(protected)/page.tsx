// app\admin\(protected)\page.tsx
import Link from 'next/link';
import {
  ArrowUpRight,
  Layers3,
  PanelsTopLeft,
  Mail,
  Users,
  Plus,
  ShieldCheck,
  FileSpreadsheet,
  Download,
  Database,
} from 'lucide-react';

import Container from '@/components/ui/Container';

const sections = [
  {
    href: '/admin/fabrics',
    title: 'Fabrics',
    description: 'Add, edit and manage fabric catalogue records.',
    icon: Layers3,
  },
  {
    href: '/admin/designs',
    title: 'Curtain Designs',
    description: 'Create, edit and manage curtain designs.',
    icon: PanelsTopLeft,
  },
  {
    href: '/admin/enquiries',
    title: 'Enquiries',
    description: 'Review customer requests and follow-ups.',
    icon: Mail,
  },
  {
    href: '/admin/users',
    title: 'Administrators',
    description: 'Manage team members and account access.',
    icon: Users,
  },
] as const;

const primary =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[#20372E] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#34563E]';

const secondary =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[#D6DED2] bg-white px-5 py-2.5 text-sm font-medium text-[#20372E] transition-colors hover:bg-[#F5F6F2]';

export default function Admin() {
  return (
    <Container
      fluid
      as="section"
      className="min-w-0 py-6 text-[#20372E] md:py-8"
      style={{ fontFamily: "'Manrope', sans-serif" }}
    >

      {/* Dashboard Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">

        <div>
          <p className="mb-2 text-[10px] font-medium uppercase tracking-[0.22em] text-muted">
            Administration
          </p>

          <h1 className="heading m-0 text-[28px] font-semibold tracking-tight md:text-[32px]">
            Overview
          </h1>

          <p className="mt-3 max-w-3xl text-sm leading-6 text-muted">
            Manage fabric collections, curtain designs,
            customer enquiries and administrator accounts
            from one central dashboard.
          </p>
        </div>

        <div className="inline-flex items-center gap-2 rounded-lg border border-[#D6DED2] bg-[#E8F0E3] px-4 py-2.5 text-xs font-medium text-[#20372E]">
          <ShieldCheck size={16} />
          Administrator Access
        </div>

      </div>

      {/* Dashboard Cards */}
      <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">

        {sections.map(({ href, title, description, icon: Icon }) => (
          <Link
            href={href}
            key={href}
            className="group rounded-xl border border-[#DFE4DA] bg-white p-5 shadow-sm transition-all duration-200 hover:border-[#849B89] hover:shadow-md"
          >

            <div className="flex items-start justify-between">
              <span className="grid size-10 place-items-center rounded-lg bg-[#E8F0E3] text-[#20372E]">
                <Icon size={20} strokeWidth={1.6} />
              </span>

              <ArrowUpRight
                size={17}
                className="text-[#738377] transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
              />
            </div>

            <h2 className="mt-4 text-[16px] font-semibold">
              {title}
            </h2>

            <p className="mb-0 mt-2 text-[13px] leading-6 text-muted">
              {description}
            </p>

          </Link>
        ))}

      </div>

      {/* Catalogue Management */}
      <section className="mt-7">

        <div className="mb-4">
          <h2 className="heading m-0 text-xl font-semibold">
            Catalogue Management
          </h2>

          <p className="mt-2 text-sm text-muted">
            Manage your fabric and curtain design content.
          </p>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">

          {/* Add Fabric */}
          <div className="flex h-full flex-col rounded-xl border border-[#DFE4DA] bg-white p-5">

            <div className="mb-4 flex items-center gap-3">
              <span className="grid size-11 place-items-center rounded-lg bg-[#E8F0E3]">
                <Layers3 size={21} />
              </span>

              <div>
                <h3 className="m-0 text-base font-semibold">
                  Fabric Catalogue
                </h3>
                <p className="m-0 mt-1 text-xs text-muted">
                  Manage fabric records and drafts
                </p>
              </div>
            </div>

            <p className="mb-5 text-sm leading-6 text-muted">
              Add new fabrics, update categories, colours,
              textures, specifications and catalogue images.
            </p>

            <div className="mt-auto flex flex-wrap gap-2">
              <Link
                href="/admin/fabrics"
                className={primary}
              >
                <Plus size={16} />
                Manage Fabrics
              </Link>

              <Link
                href="/admin/fabrics"
                className={secondary}
              >
                <Download size={16} />
                Export Options
              </Link>
            </div>

          </div>

          {/* Add Curtain Designs */}
          <div className="flex h-full flex-col rounded-xl border border-[#DFE4DA] bg-white p-5">

            <div className="mb-4 flex items-center gap-3">
              <span className="grid size-11 place-items-center rounded-lg bg-[#E8F0E3]">
                <PanelsTopLeft size={21} />
              </span>

              <div>
                <h3 className="m-0 text-base font-semibold">
                  Curtain Designs
                </h3>

                <p className="m-0 mt-1 text-xs text-muted">
                  Manage curtain design configurations
                </p>
              </div>
            </div>

            <p className="mb-5 text-sm leading-6 text-muted">
              Create new curtain designs, configure fabrics,
              colours, room selections and curtain layers
              using the existing design editor.
            </p>

            <div className="mt-auto flex flex-wrap gap-2">
              <Link
                href="/admin/designs"
                className={primary}
              >
                <Plus size={16} />
                Manage Designs
              </Link>

              <Link
                href="/admin/designs"
                className={secondary}
              >
                View Designs
              </Link>
            </div>

          </div>

        </div>

      </section>

      {/* Catalogue Data */}
      <section className="mt-7 rounded-xl border border-[#DFE4DA] bg-white p-5 md:p-6">

        <div className="flex flex-wrap items-start justify-between gap-4">

          <div className="flex items-start gap-4">

            <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-[#E8F0E3]">
              <FileSpreadsheet size={22} />
            </span>

            <div>
              <h2 className="heading m-0 text-lg font-semibold">
                Catalogue Data Management
              </h2>

              <p className="mb-0 mt-2 max-w-2xl text-sm leading-6 text-muted">
                Manage catalogue exports and prepare structured
                fabric and curtain design information for review.
                Excel import will be available after the import
                module is configured.
              </p>
            </div>

          </div>

          <div className="flex flex-wrap gap-2">
            <Link href="/admin/fabrics" className={secondary}>
              <Download size={16} />
              Fabric Catalogue
            </Link>

            <Link href="/admin/designs" className={secondary}>
              <Database size={16} />
              Design Records
            </Link>
          </div>

        </div>

      </section>

      {/* Access Notice */}
      <div className="mt-5 flex items-start gap-3 rounded-lg bg-[#E8F0E3] p-4">

        <ShieldCheck
          size={19}
          className="mt-0.5 shrink-0"
        />

        <p className="m-0 text-xs leading-6 text-[#34563E]">
          Catalogue management is restricted to authorized
          Dcorhome administrators. Draft changes remain private
          until reviewed and published through the approved
          deployment process.
        </p>

      </div>

    </Container>
  );
}
