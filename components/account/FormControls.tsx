
"use client";

import { useState, type InputHTMLAttributes } from "react";
import { Eye, EyeOff } from "lucide-react";

export const inputClass =
  "mt-2 min-h-12 w-full min-w-0 border border-solid border-[#cbcfc2] bg-paper px-4 text-base text-ink outline-offset-4 focus:outline-2 focus:outline-ink";

export const buttonClass =
  "inline-flex min-h-12 items-center justify-center bg-ink px-7 py-3 text-[15px] text-paper disabled:cursor-wait disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-4";

/* Normal Input Field */
export function Field({
  label,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & {
  label: string;
}) {
  return (
    <label className="block text-[14px] text-ink">
      {label}
      <input {...props} className={inputClass} />
    </label>
  );
}

/* Password Input Field */
export function PasswordField({
  label = "Password",
  ...props
}: InputHTMLAttributes<HTMLInputElement> & {
  label?: string;
}) {
  const [visible, setVisible] = useState(false);

  return (
    <label className="block text-[14px] text-ink">
      {label}

      <span className="relative block">

        <input
          {...props}
          type={visible ? "text" : "password"}
          className={`${inputClass} pr-12`}
        />

        <button
          type="button"
          aria-label={`${visible ? "Hide" : "Show"} ${label.toLowerCase()}`}
          aria-pressed={visible}
          onClick={() => setVisible(previous => !previous)}
          className="absolute inset-y-0 right-0 mt-2 flex w-12 cursor-pointer items-center justify-center border-0 bg-transparent p-0 text-[#666E61] transition-colors duration-200 hover:text-[#24382E] focus-visible:outline-2 focus-visible:outline-ink"
        >
          {visible ? (
            <Eye
              size={20}
              strokeWidth={1.8}
              aria-hidden="true"
            />
          ) : (
            <EyeOff
              size={20}
              strokeWidth={1.8}
              aria-hidden="true"
            />
          )}
        </button>

      </span>
    </label>
  );
}

/* Form Feedback */
export function Feedback({
  children,
}: {
  children: React.ReactNode;
}) {
  return children ? (
    <p
      role="status"
      className="border-l-2 border-ink bg-[#e9eee7] p-4 text-[14px] leading-6 text-ink"
    >
      {children}
    </p>
  ) : null;
}
