import { ChevronDown, Mail } from 'lucide-react';
import { enquiryStatusLabels } from '@/lib/enquiries';
import { customerEnquiries } from '@/lib/server/enquiry-store';
import { logDatabaseFailure } from '@/lib/server/database-diagnostics';

export default async function AccountEnquiries({ userId }: { userId: string }) {
  const enquiries = await customerEnquiries(userId).catch(error => {
    logDatabaseFailure('account_enquiries', error);
    return null;
  });

  if (!enquiries?.length) {
    return (
      <div className="rounded-xl border border-[#E9E1D6] bg-[#F8F5EF] px-6 py-10 text-center">
        <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-[#E8DFD2]">
          <Mail size={30} className="text-[#806A49]" />
        </div>
        <p role="status" className="m-0 text-sm leading-relaxed text-[#746D62]">
          {enquiries ? 'No enquiries are linked to your account yet.' : 'Unable to load your enquiries. Please try again later.'}
        </p>
      </div>
    );
  }

  return (
    <div className="grid gap-4">
      {enquiries.map(({ id, reference, createdAt, status, data }) => {
        const fabric = data.selectedFabric;
        const design = data.designDetails?.rows || [];
        const curtains = design.filter(row => ['Main Curtain', 'Sheer Curtain'].includes(row.label) && row.value !== 'None');
        const product = fabric?.name || curtains.map(row => row.value).join(' / ') || data.interest || data.enquiryType;
        const fields = [
          ['Reference', reference], ['Enquiry type', data.enquiryType], ['Request', data.requestPurpose],
          ['Colour', fabric?.color || data.color], ['Quantity (m)', fabric?.quantityMetres],
          ...design.map(row => [row.label, row.value]),
          ['Room', data.room], ['Measurements', data.measurements], ['Message', data.message],
        ];
        return (
          <article key={id} className="min-w-0 rounded-xl border border-[#E9E1D6] bg-[#F8F5EF] p-5 text-sm [overflow-wrap:anywhere]">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="mb-2 text-lg font-semibold text-[#244536]">{String(product || 'Product not specified')}</h3>
                <p className="m-0 text-[#71634F]">Enquiry ID {id}</p>
                <time className="mt-1 block text-[#71634F]" dateTime={createdAt.toISOString()}>
                  Submitted {createdAt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })}
                </time>
              </div>
              <span className="rounded-full bg-[#E5ECE2] px-4 py-1.5 font-medium text-[#244536]">{enquiryStatusLabels[status]}</span>
            </div>
            <details className="group mt-2">
              <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-2 font-semibold text-[#244536] hover:underline [&::-webkit-details-marker]:hidden">
                <span className="group-open:hidden">View Details</span>
                <span className="hidden group-open:inline">Hide Details</span>
                <ChevronDown size={16} className="group-open:rotate-180" />
              </summary>
              <dl className="m-0 grid gap-3 border-t border-[#DED2C1] pt-4">
                {fields.map(([label, value], index) => value ? (
                  <div key={index} className="grid gap-1 sm:grid-cols-[10rem_1fr]">
                    <dt className="font-medium text-[#71634F]">{String(label)}</dt>
                    <dd className="m-0 whitespace-pre-wrap">{String(value)}</dd>
                  </div>
                ) : null)}
              </dl>
            </details>
          </article>
        );
      })}
    </div>
  );
}
