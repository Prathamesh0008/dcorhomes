
"use client";

import { useState } from "react";
import { LogOut } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { Feedback } from "./FormControls";

export function Logout({
  compact = false,
  redirectTo = '/admin/login',
}: {
  compact?: boolean;
  redirectTo?: string;
} = {}) {

  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function logout() {
    if (busy) return;

    setBusy(true);
    setMessage("");

    try {
      const result = await authClient.signOut();

      if (result.error || !result.data?.success) {
        throw Error("Sign-out failed.");
      }

      window.location.replace(redirectTo);

    } catch {
      setMessage("Could not log out. Please try again.");
      setBusy(false);
    }
  }

  return (
    <div className="flex w-full flex-col gap-2">

      <button
        type="button"
        disabled={busy}
        aria-busy={busy}
        aria-label="Logout"
        title="Logout"
        onClick={logout}
        className={`
          inline-flex min-h-11 w-full
          items-center justify-center gap-3
          rounded-lg border border-white/30
          bg-transparent px-3
          text-sm font-medium text-white
          transition-colors duration-200
          hover:bg-white/10
          disabled:cursor-wait disabled:opacity-50
          ${compact ? "lg:px-0" : ""}
        `}
      >

        <LogOut
          size={18}
          strokeWidth={1.7}
          className="shrink-0"
          aria-hidden="true"
        />

        <span className={compact ? "lg:hidden" : ""}>
          {busy ? "Logging out..." : "Logout"}
        </span>

      </button>

      <Feedback>{message}</Feedback>

    </div>
  );
}
