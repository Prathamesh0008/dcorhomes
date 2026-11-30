"use client";
import { useState } from "react";
import { LogOut } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { Feedback } from "./FormControls";
export function Logout() {
  const [busy, setBusy] = useState(false), [message, setMessage] = useState("");

  async function logout() {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const result = await authClient.signOut();
      if (result.error || !result.data?.success) throw Error("Sign-out failed.");
      window.location.replace("/admin/login");
    } catch {
      setMessage("Could not log out. Please try again.");
      setBusy(false);
    }
  }

  return (
    <div className="flex max-w-36 flex-col items-end gap-2 sm:max-w-56">
      <button
        type="button"
        disabled={busy}
        aria-busy={busy}
        className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-white bg-transparent px-3 text-sm font-medium text-white transition-colors hover:bg-white/10 disabled:opacity-50 sm:px-4"
        onClick={logout}
      >
        <LogOut size={16} strokeWidth={1.6} aria-hidden="true" />
        Logout
      </button>
      <Feedback>{message}</Feedback>
    </div>
  );
}
