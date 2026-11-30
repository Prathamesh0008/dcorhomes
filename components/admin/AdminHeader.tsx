import Image from "next/image";
import { Logout } from "@/components/account/AccountActions";

export default function AdminHeader({ signedIn }: { signedIn: boolean }) {
  return (
    <header className="flex min-h-[100px] items-center justify-between gap-3 border-b border-white/15 bg-[#1C352C] px-[18px] py-3 text-white sm:px-9 lg:px-[50px]">
      <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
        <Image
          src="/branding/dcorhome-logo.png"
          alt="DCOR HOME"
          width={2933}
          height={560}
          sizes="(min-width: 1024px) 225px, (min-width: 640px) 180px, (min-width: 380px) 128px, 96px"
          className="h-auto w-24 shrink-0 brightness-0 invert min-[380px]:w-32 sm:w-[180px] lg:w-[225px]"
        />
        <p className="m-0 inline-flex items-center gap-2 whitespace-nowrap text-xs font-medium sm:gap-3 sm:text-sm">
          <span aria-hidden="true">|</span>
          Admin Portal
        </p>
      </div>
      {signedIn && <Logout />}
    </header>
  );
}
