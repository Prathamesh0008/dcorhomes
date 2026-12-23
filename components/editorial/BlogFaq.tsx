"use client";

import { useId, useState } from "react";

type Question = { question: string; answer: string };

export default function BlogFaq({ items }: { items: Question[] }) {
  const id = useId();
  const [open, setOpen] = useState<number | null>(null);

  return (
    <div className="grid gap-3 sm:gap-4">
      {items.map(({ question, answer }, index) => {
        const expanded = open === index;
        const panel = `${id}-answer-${index}`;

        return (
          <div
            key={question}
            className={`rounded-2xl border border-solid bg-white transition-colors ${expanded ? "border-[#a8c3b2]" : "border-[#e1e6df]"}`}
          >
            <h3 className="m-0!">
              <button
                type="button"
                aria-expanded={expanded}
                aria-controls={panel}
                onClick={() => setOpen(expanded ? null : index)}
                className="group flex w-full items-center justify-between gap-4 rounded-2xl border-0 bg-transparent px-5 py-5 text-left text-base font-bold leading-snug text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#236044] sm:gap-6 sm:px-7 sm:py-6 sm:text-lg"
              >
                <span className="min-w-0 break-words">{question}</span>
                <span aria-hidden="true" className="relative grid size-8 shrink-0 place-items-center rounded-full bg-[#246343] text-white transition-colors group-hover:bg-[#194a33] sm:size-9">
                  <span className="absolute h-0.5 w-4 rounded-full bg-current" />
                  <span className={`absolute h-0.5 w-4 rounded-full bg-current transition-transform duration-300 motion-reduce:transition-none ${expanded ? "rotate-0" : "rotate-90"}`} />
                </span>
              </button>
            </h3>
            <div
              id={panel}
              aria-hidden={!expanded}
              className={`grid transition-[grid-template-rows,opacity] duration-300 ease-in-out motion-reduce:transition-none ${expanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}
            >
              <div className="min-h-0 overflow-hidden">
                <p className="m-0! px-5 pb-5 text-[15px] leading-relaxed text-[#536259] sm:px-7 sm:pb-6 sm:pr-20 sm:text-base">
                  {answer}
                </p>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
