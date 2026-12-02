"use client";
import { useShowroomWhatsApp, useFabricRecords } from "@/components/curtains/FabricCatalogueProvider";
import { useSearchParams } from 'next/navigation';
import { designEnquiryDetails, readEnquiryDesign } from '@/lib/manual-visualizer/enquiry';
import { validateDesign, type VisualizerDesign } from '@/lib/manual-visualizer/model';
import { publishedFabricIds } from '@/lib/manual-visualizer/published-material';
import { loadStudioRecords } from '@/lib/manual-visualizer/studio-records-client';
import { enquiryAttempt, enquiryReceipt, type EnquiryAttempt } from '@/lib/enquiry-submission';
import { whatsappHref } from "@/lib/curtains/enquiry";
import OfficeDetails from "@/components/editorial/OfficeDetails";
import { business } from "@/lib/business";
import { typography } from "@/lib/typography";
import { designOptions } from "@/lib/design-options";
import { products } from "@/lib/catalog";
import PageIntro from "@/components/editorial/PageIntro";
import Container from "@/components/ui/Container";
import Eyebrow from "@/components/ui/Eyebrow";
import { FormEvent, Suspense, useState, useEffect, useRef } from "react";
import Link from "next/link";
import { ArrowUpRight, Check, ChevronDown, Copy, Mail, MessageCircle, Phone, Sparkles, } from "lucide-react";
export default function ContactPage() {
    return <Suspense fallback={<Container className="py-16">Opening your enquiry…</Container>}><ContactContent/></Suspense>;
}
function ContactContent() {
    const records = useFabricRecords(), search = useSearchParams(), query = search.toString();
    const [design, setDesign] = useState<VisualizerDesign | null>(null), [designWarning, setDesignWarning] = useState('');
    const [designRecords, setDesignRecords] = useState(records);
    const selectedDesign = design ? designEnquiryDetails(design, designRecords) : null;
    const whatsappNumber = useShowroomWhatsApp();
    const [form, setForm] = useState({
        name: "",
        email: "",
        phone: "",
        room: "Living room",
        interest: "Curtain consultation",
        message: "",
        enquiryType: "General Enquiry",
        color: "",
    });
    const [extra, setExtra] = useState({ city: '', method: 'Email', measurements: '', website: '', consent: false });
    const submitLock = useRef(false), submission = useRef<EnquiryAttempt | null>(null);
    useEffect(() => {
        const q = new URLSearchParams(query), controller = new AbortController();
        async function restore() {
            let recovered: VisualizerDesign | null = null, warning = '', available = records;
            try {
                const raw = readEnquiryDesign(q);
                const ids = publishedFabricIds(raw);
                if (ids.length) available = await loadStudioRecords(records, ids, controller.signal);
                if (raw !== null) recovered = validateDesign(raw, available);
            } catch { warning = 'Your selected design could not be recovered. Reopen it in Design Studio in this browser, or send a general enquiry below.'; }
            if (controller.signal.aborted) return;
            if (q.has('designUnavailable') || q.has('designId')) warning ||= 'This design is unavailable here. Reopen it in Design Studio, or send a general enquiry below.';
            setDesignRecords(available); setDesign(recovered); setDesignWarning(warning);
            const details = recovered ? designEnquiryDetails(recovered, available) : null;
            setForm(f => ({ ...f, message: '', enquiryType: recovered ? 'Design Enquiry' : q.has('measurements') ? 'Measurement Assistance' : q.has('interest') && !warning ? 'Curtain Fabric Enquiry' : 'General Enquiry', interest: recovered || warning ? '' : products.find(p => p.id === q.get('interest'))?.name || q.get('interest')?.slice(0, 100) || '', room: details?.rows[0].value || q.get('room')?.slice(0, 60) || 'Living room' }));
            setExtra(e => ({ ...e, measurements: q.get('measurements')?.slice(0, 1500) || '' }));
            submission.current = null;
        }
        void restore();
        return () => controller.abort();
    }, [query, records]);
    const [busy, setBusy] = useState(false), [status, setStatus] = useState<"idle" | "success" | "error">("idle"), [message, setMessage] = useState("");
    const summary = `Dcorhome consultation request\nName: ${form.name}\nEmail: ${form.email}\nPhone: ${form.phone || "Not given"}\n${selectedDesign ? selectedDesign.rows.map(row => row.label + ': ' + row.value).join('\n') + '\n' + selectedDesign.disclaimer : 'Room: ' + form.room + '\nInterest: ' + form.interest}\nNotes: ${form.message || "None"}\nCity: ${extra.city}\nContact method: ${extra.method}\nMeasurements: ${extra.measurements}`;
    const whatsapp = whatsappHref(whatsappNumber, selectedDesign ? 'I would like help with this curtain design.\n' + selectedDesign.rows.map(row => row.label + ': ' + row.value).join('\n') : 'I would like help with a curtain enquiry.');
    async function submit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        if (submitLock.current)
            return;
        submitLock.current = true;
        setBusy(true);
        setStatus("idle");
        try {
            submission.current = enquiryAttempt(submission.current, { ...form, ...extra, ...(design ? { visualizer: design } : {}) });
            const response = await fetch("/api/enquiries", {
                method: "POST",
                headers: { "Content-Type": "application/json", "Idempotency-Key": submission.current.id },
                body: submission.current.body,
            });
            const json: { error?: string; accepted?: boolean; stored?: boolean; reference?: string; notified?: boolean } = await response.json().catch(() => ({}));
            if (!response.ok)
                throw new Error(json.error || "Could not submit your request.");
            const receipt = enquiryReceipt(json);
            submission.current = null;
            setStatus("success");
            setMessage(receipt);
            setForm({
                name: "",
                email: "",
                phone: "",
                room: "Living room",
                interest: "Curtain consultation",
                message: "",
                enquiryType: "General Enquiry",
                color: "",
            });
            setExtra({ city: "", method: "Email", measurements: "", website: "", consent: false });
            setDesign(null); setDesignWarning('');
        }
        catch (err) {
            setStatus("error");
            setMessage(err instanceof Error ? err.message : "Could not send your request.");
        }
        finally {
            submitLock.current = false;
            setBusy(false);
        }
    }
    return (<>
      <PageIntro eyebrow="A PERSONAL CONVERSATION" title={<>
            Let&apos;s talk about
            <br />
            <em className="font-serif font-normal text-[#97836b]">your windows.</em>
          </>} description="From the first fabric sample to the finished window. Tell us a little about your room and what you have in mind." image="/images/sheer-window.jpg" alt="Soft daylight filtering through a real white sheer curtain"/>
      <Container as="section" className="grid grid-cols-[.87fr_1.13fr] py-20 gap-[90px] max-[1271px]:gap-[50px] max-[981px]:block max-[981px]:gap-8 max-[681px]:pt-[77px] max-[681px]:pb-[78px] max-[681px]:block">
        <div>
          <Eyebrow>PERSONAL DESIGN SUPPORT</Eyebrow>
          <h2 className={`my-6 mx-0 max-[981px]:text-[44px] max-[681px]:text-[40px] ${typography.section}`}>
            We&apos;d love to hear
            <br />
            what you&apos;re{" "}
            <em className="font-serif italic font-normal text-[#a28d75]">
              imagining.
            </em>
          </h2>
          <p className="text-[14px] text-[#798177] leading-[1.9] max-w-[440px] mb-10">
            Whether you&apos;re dressing one window or refreshing your entire
            home, share your ideas with us. We&apos;re here to help you navigate
            the details.
          </p>
          <div className="mb-8"><p className="text-[12px] uppercase tracking-[2px] text-muted">Email the atelier</p><a href="mailto:sales@dcorhome.com" className="inline-flex min-h-12 break-all items-center text-[21px] underline underline-offset-4">{business.email}</a><button type="button" className="ml-2 min-h-11 px-3 text-[13px] underline" onClick={() => navigator.clipboard.writeText(business.email).then(() => { setStatus("idle"); setMessage("Email address copied."); }).catch(() => { setStatus("idle"); setMessage("Please select and copy the email address above."); })}>Copy email</button><p aria-live="polite" className="text-[14px]">{status === "idle" ? message : ""}</p></div><div className="mb-10 border-t border-solid border-[#e1e3d9] pt-7"><OfficeDetails/></div><div className="border-t border-solid border-t-[#e1e3d9]">
            <div className="flex py-[23px] px-0 gap-[17px] border-b border-solid border-b-[#e1e3d9]">
              <span className="h-10 w-10 bg-[#eef0e9] grid place-items-center text-[#849284] shrink-0">
                <Sparkles size={20}/>
              </span>
              <div>
                <h3 className="text-[14px] font-[650] mt-[3px] mb-1.5 mx-0">
                  Style consultations
                </h3>
                <p className={`text-[#849086] m-0 ${typography.body}`}>
                  Choose a look and finish for your space.
                </p>
              </div>
            </div>
            <div className="flex py-[23px] px-0 gap-[17px] border-b border-solid border-b-[#e1e3d9]">
              <span className="h-10 w-10 bg-[#eef0e9] grid place-items-center text-[#849284] shrink-0">
                <MessageCircle size={20}/>
              </span>
              <div>
                <h3 className="text-[14px] font-[650] mt-[3px] mb-1.5 mx-0">
                  Fabric & color advice
                </h3>
                <p className={`text-[#849086] m-0 ${typography.body}`}>
                  Find the mood, texture and palette that fit.
                </p>
              </div>
            </div>
            <div className="flex py-[23px] px-0 gap-[17px] border-b border-solid border-b-[#e1e3d9]">
              <span className="h-10 w-10 bg-[#eef0e9] grid place-items-center text-[#849284] shrink-0">
                <Phone size={20}/>
              </span>
              <div>
                <h3 className="text-[14px] font-[650] mt-[3px] mb-1.5 mx-0">
                  Measurements & planning
                </h3>
                <p className={`text-[#849086] m-0 ${typography.body}`}>
                  Talk through sizing and getting a final quote.
                </p>
              </div>
            </div>
          </div>
          <div className="text-[14px] tracking-[1.2px] text-[#999e93] font-bold mt-[35px]">
            NOT QUITE READY?{" "}
            <Link className="flex items-center text-[#3a523c] mt-2.5 gap-2" href="/studio">
              EXPLORE THE DESIGN STUDIO <ArrowUpRight size={15}/>
            </Link>
          </div>
        </div>
        <div className="bg-[#f5f3ec] p-[45px] max-[981px]:p-[31px] max-[981px]:mt-10 max-[681px]:py-[26px] max-[681px]:px-5">
          <Eyebrow>TELL US ABOUT YOUR PROJECT</Eyebrow>
          <h2 className={`mt-[13px] mb-[5px] mx-0 max-[681px]:text-[36px] ${typography.section}`}>
            Let&apos;s get started.
          </h2>
          <p className={`text-[#7f867c] mt-3.5 mb-[31px] mx-0 ${typography.body}`}>
            Leave a few details and we&apos;ll take it from there.
          </p>
          {whatsapp && <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="mb-6 inline-flex min-h-12 items-center gap-3 border-b border-solid border-ink text-[15px]"><MessageCircle size={18}/> Enquire on WhatsApp</a>}<form onSubmit={submit}>
            <fieldset disabled={busy} className="m-0 min-w-0 border-0 p-0">
            {designWarning && <p role="status" className="mb-6 border-l-2 border-[#a28d75] bg-[#fffaf0] p-4 text-sm leading-6 text-ink">{designWarning}</p>}
            {selectedDesign && <section aria-label="Your Selected Design" className="mb-6 rounded-lg border border-[#d8dcd3] bg-[#fffcf7] p-5"><p className="text-[10px] uppercase tracking-[2px] text-muted">From Design Studio</p><h3 className="mb-4 mt-2 text-xl font-medium text-ink">Your Selected Design</h3><dl className="space-y-3">{selectedDesign.rows.map(row => <div key={row.label} className="grid gap-1 text-sm sm:grid-cols-[1fr_1.3fr] sm:gap-4"><dt className="text-muted">{row.label}</dt><dd className="m-0 break-words text-ink">{row.value}</dd></div>)}</dl><p className="mb-0 mt-4 border-t border-[#e1e3d9] pt-3 text-xs leading-5 text-muted">{selectedDesign.disclaimer}</p></section>}
            <label className="mb-6 block text-[14px] text-ink">Enquiry type *<select required value={form.enquiryType} onChange={e => setForm({...form, enquiryType:e.target.value})} className="mt-2 min-h-12 w-full border border-solid border-[#d8dcd3] bg-paper px-3 text-base">{[...(design ? ['Design Enquiry'] : []), ...business.enquiryTypes].map(type => <option key={type}>{type}</option>)}</select></label>
            <div className="grid grid-cols-[1fr_1fr] gap-y-6 gap-x-[17px] mb-[29px] max-[681px]:gap-y-[18px] max-[681px]:gap-x-3 max-[681px]:grid-cols-[1fr]">
              <label className="block text-[14px] text-[#647163] font-bold max-[681px]:text-[13px]">
                Full Name <span className="text-[#b97967]">*</span>
                <input className="w-full block mt-2.5 h-[46px] rounded-[0] bg-[#fffcf7] text-[#344235] [outline-color:#899988] text-[16px] py-0 px-3.5 border border-solid border-[#d8dcd3] max-[681px]:text-[16px] max-[681px]:px-2.5" required maxLength={100} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Your full name"/>
              </label>
              <label className="block text-[14px] text-[#647163] font-bold max-[681px]:text-[13px]">
                Email Address (or phone below)
                <input className="w-full block mt-2.5 h-[46px] rounded-[0] bg-[#fffcf7] text-[#344235] [outline-color:#899988] text-[16px] py-0 px-3.5 border border-solid border-[#d8dcd3] max-[681px]:text-[16px] max-[681px]:px-2.5" required={!form.phone.trim()} maxLength={200} type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="you@example.com"/>
              </label>
              <label className="block text-[14px] text-[#647163] font-bold max-[681px]:text-[13px]">
                Phone Number (or email above){" "}
                <input className="w-full block mt-2.5 h-[46px] rounded-[0] bg-[#fffcf7] text-[#344235] [outline-color:#899988] text-[16px] py-0 px-3.5 border border-solid border-[#d8dcd3] max-[681px]:text-[16px] max-[681px]:px-2.5" required={!form.email.trim()} minLength={7} maxLength={30} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} type="tel" placeholder="+91 ..."/>
              </label>
              {!selectedDesign && <><label className="block text-[14px] text-[#647163] font-bold max-[681px]:text-[13px]">
                Space you're designing
                <div className="relative mt-2">
                  <select className="appearance-none w-full h-[46px] bg-[#fffefa] text-[#25342f] pr-8 pl-[13px] [outline-color:#899988] text-[14px] mt-2.5 py-0 border border-solid border-[#d8dcd3] max-[681px]:pl-2 max-[681px]:text-[16px]" value={form.room} onChange={(e) => setForm({ ...form, room: e.target.value })}>
                    {[...new Set([...designOptions.rooms, "Whole home", "Other", form.room])].map((v) => (<option key={v}>{v}</option>))}
                  </select>
                  <ChevronDown className="absolute right-3 top-[50%] [transform:translateY(-50%)] pointer-events-none text-[#798277]" size={16}/>
                </div>
              </label>
              <label className="[grid-column:1/-1] block text-[14px] text-[#647163] font-bold max-[681px]:text-[13px]">
                Interested fabric (optional)
                <div className="relative mt-2">
                  <input className="mt-2 min-h-12 w-full border border-solid border-[#d8dcd3] bg-paper px-3 text-base" maxLength={100} value={form.interest} onChange={e => setForm({...form, interest:e.target.value})}/>
                </div>
              </label>
              </>}
              <label className="[grid-column:1/-1] block text-[14px] text-[#647163] font-bold max-[681px]:text-[13px]">
                Additional Message{" "}
                <small className="text-[14px] tracking-[1px] text-[#a0a59b]">
                  OPTIONAL
                </small>
                <textarea className="w-full block mt-2.5 h-auto rounded-[0] bg-[#fffcf7] text-[#344235] [outline-color:#899988] text-[16px] min-h-[113px] resize-y p-[13px] border border-solid border-[#d8dcd3]" rows={5} maxLength={2000} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} placeholder="Your ideas, window measurements, preferred styles, or anything that would help us..."/>
              </label>
            </div>
            <details className="my-5 border-y border-solid border-[#d8dcd3] py-2"><summary className="min-h-12 cursor-pointer py-3 text-[15px]">Optional project details</summary><div className="my-5 grid gap-4 sm:grid-cols-2"><label className="text-[14px] text-muted">Interested colour<input value={form.color} onChange={e => setForm(f => ({...f,color:e.target.value}))} maxLength={100} className="mt-2 h-11 w-full border border-solid border-[#d8dcd3] bg-paper px-3"/></label><label className="text-[14px] text-muted">City<input value={extra.city} onChange={e => setExtra(x => ({ ...x, city: e.target.value }))} maxLength={100} className="mt-2 h-11 w-full border border-solid border-[#d8dcd3] bg-paper px-3"/></label><label className="text-[14px] text-muted">Preferred contact method<select value={extra.method} onChange={e => setExtra(x => ({ ...x, method: e.target.value }))} className="mt-2 h-11 w-full border border-solid border-[#d8dcd3] bg-paper px-3"><option>Email</option><option>Phone</option></select></label><label className="text-[14px] text-muted sm:col-span-2">Preliminary measurements<textarea value={extra.measurements} maxLength={1500} onChange={e => setExtra(x => ({ ...x, measurements: e.target.value }))} className="mt-2 min-h-24 w-full border border-solid border-[#d8dcd3] bg-paper p-3"/></label><label aria-hidden="true" className="hidden">Website<input tabIndex={-1} autoComplete="off" value={extra.website} onChange={e => setExtra(x => ({ ...x, website: e.target.value }))}/></label></div></details><label className="mb-5 flex items-start gap-3 text-[14px] leading-relaxed text-muted"><input type="checkbox" required checked={extra.consent} onChange={e => setExtra(x => ({ ...x, consent: e.target.checked }))} className="mt-1 h-4 w-4 shrink-0"/> <span>I agree to the use of my details to respond to this request. <Link href="/privacy" className="underline">Read the privacy notice.</Link></span></label>
            <button type="submit" className="group/contact1 inline-flex items-center justify-center min-h-14 text-[13px] tracking-[.35px] font-medium transition-[transform,background,color] duration-250 ease-[ease] whitespace-nowrap text-[white] bg-ink w-full py-0 px-[25px] gap-7 border border-solid border-[transparent] hover:[transform:translateY(-2px)] hover:bg-[#40564a]" disabled={busy}>
              {busy ? "Sending your enquiry..." : "Send my enquiry"}{" "}
              <ArrowUpRight className="transition-transform duration-250 ease-[ease] group-hover/contact1:[transform:translate(3px,-3px)]" size={18}/>
            </button>
            <p className="text-center text-[#9a9f95] text-[13px] mt-[15px] mb-0 mx-0">
              We use your contact details only to respond to your enquiry.
            </p>
            {status !== "idle" && (<div role="status" className="flex items-start leading-[1.5] bg-[#e9eee7] text-[14px] mt-[15px] text-[#3a5940] p-3.5 gap-3 [&[data-status=error]]:bg-[#f8eae5] [&[data-status=error]]:text-[#935d4c]" data-status={status}>
                {status === "success" ? (<Check size={18}/>) : (<Mail size={18}/>)}
                <span>{message}</span>
              </div>)}
            {status === "error" && (<button type="button" onClick={() => navigator.clipboard
                .writeText(summary)
                .then(() => setMessage("Details copied. Your enquiry has not been sent; keep a copy for later."))} className="bg-none bg-transparent text-[#3c5943] underline flex items-center text-[14px] mt-[15px] p-0 gap-[9px] border-0">
                <Copy size={15}/> Copy my enquiry instead
              </button>)}
            </fieldset>
          </form>
        </div>
      </Container>
    </>);
}
