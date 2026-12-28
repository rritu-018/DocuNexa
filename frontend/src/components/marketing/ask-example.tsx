"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/*
 * A made-up lease you can question. It shows the one idea behind DocuNexa: an
 * answer is only useful if you can see the line it came from.
 */
const questions = [
  { id: "tenant", ask: "Who is the tenant?", answer: "Asha Rao", where: "Clause 1" },
  { id: "end", ask: "When does the lease end?", answer: "31 January 2028", where: "Clause 3" },
  { id: "rent", ask: "How much is the monthly rent?", answer: "£1,450", where: "Clause 4" },
  {
    id: "notice",
    ask: "How much notice to leave?",
    answer: "Two months, in writing",
    where: "Clause 6",
  },
] as const;

type QuestionId = (typeof questions)[number]["id"];

export function AskExample({ children }: { children: React.ReactNode }) {
  const [picked, setPicked] = useState<QuestionId>("rent");
  const [drawn, setDrawn] = useState(false);
  const [link, setLink] = useState<{ path: string; x: number; y: number } | null>(null);
  const frame = useRef<HTMLDivElement>(null);
  const answer = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLDivElement>(null);

  // Draw the first stroke after the page appears, and keep the line between
  // the answer and its source attached when the layout changes.
  useEffect(() => {
    const measure = () => {
      const from = answer.current?.getBoundingClientRect();
      const base = frame.current?.getBoundingClientRect();
      const sheet = page.current?.getBoundingClientRect();
      const to = page.current?.querySelector(`[data-mark="${picked}"]`)?.getClientRects()[0];
      if (!from || !base || !sheet || !to || sheet.left < from.right) return setLink(null);
      const x1 = from.right - base.left;
      const y1 = from.top + from.height / 2 - base.top;
      const x2 = sheet.left - base.left;
      const y2 = to.top + to.height / 2 - base.top;
      const bend = (x2 - x1) / 2;
      setLink({
        path: `M${x1} ${y1} C${x1 + bend} ${y1} ${x2 - bend} ${y2} ${x2} ${y2}`,
        x: x2,
        y: y2,
      });
    };
    const start = requestAnimationFrame(() => {
      setDrawn(true);
      measure();
    });
    const observer = new ResizeObserver(measure);
    if (frame.current) observer.observe(frame.current);
    return () => {
      cancelAnimationFrame(start);
      observer.disconnect();
    };
  }, [picked]);

  const mark = (id: QuestionId, text: string) => (
    <span className="marker-draw" data-mark={id} data-on={drawn && picked === id}>
      {text}
    </span>
  );

  return (
    <div
      ref={frame}
      className="relative mx-auto grid w-full max-w-[1180px] gap-10 px-4 pt-10 sm:px-8 sm:pt-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,500px)] lg:gap-16 lg:pt-16"
    >
      <div className="lg:pb-20">
        {children}

        <div className="mt-9 max-w-[480px]">
          <p id="ask-example" className="text-[15px] text-white/85">
            Try it on this made-up lease:
          </p>
          <div role="group" aria-labelledby="ask-example" className="mt-3 space-y-1.5">
            {questions.map((question) => {
              const on = question.id === picked;
              return (
                <div key={question.id} ref={on ? answer : undefined}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => setPicked(question.id)}
                    className={cn(
                      "w-full rounded-lg px-4 py-2.5 text-left text-[16px] outline-offset-2 transition-colors focus-visible:outline-2 focus-visible:outline-white",
                      on ? "bg-white text-[#10183b]" : "bg-white/10 text-white hover:bg-white/20",
                    )}
                  >
                    {question.ask}
                    {on ? (
                      <span className="mt-0.5 flex items-baseline justify-between gap-4">
                        <span className="text-[20px] font-bold tracking-[-0.01em]">
                          {question.answer}
                        </span>
                        <span className="shrink-0 text-[14px] text-[#59638a]">{question.where}</span>
                      </span>
                    ) : null}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div
        ref={page}
        className="self-end rounded-t-[3px] bg-white px-6 pb-8 pt-8 text-[16px] leading-[1.65] lg:self-stretch lg:text-[17px] text-[#2c365f] shadow-[0_-8px_60px_rgba(8,14,60,0.35)] sm:px-10 sm:pt-10 lg:px-12 lg:pt-12"
      >
        <p className="text-[26px] font-bold leading-tight tracking-[-0.015em] text-[#10183b]">
          Residential lease
        </p>
        <p className="mt-1 text-[14px] text-[#59638a]">Flat 4, 18 Quay Street, Bristol</p>
        <ol className="mt-7 list-decimal space-y-4 lg:space-y-5 pl-5 marker:text-[#59638a]">
          <li>
            This agreement is between Harbour Row Lettings (the landlord) and{" "}
            {mark("tenant", "Asha Rao (the tenant)")}.
          </li>
          <li>The property is let furnished. The inventory is attached as Schedule A.</li>
          <li>
            The tenancy begins on 1 February 2027 and{" "}
            {mark("end", "ends on 31 January 2028")} unless renewed in writing.
          </li>
          <li>
            The tenant shall pay {mark("rent", "rent of £1,450 per month")}, due on the first day of
            each month.
          </li>
          <li>A deposit of £1,670 is held in a government-approved scheme.</li>
          <li>
            Either party may end this agreement by giving{" "}
            {mark("notice", "two months' notice in writing")}.
          </li>
          <li>The landlord shall keep the structure, heating and wiring in good repair.</li>
          <li>The tenant shall not sublet without the landlord&apos;s consent.</li>
        </ol>
      </div>

      {link ? (
        <svg className="pointer-events-none absolute inset-0 hidden size-full lg:block" aria-hidden>
          <path d={link.path} fill="none" stroke="#ffe94a" strokeWidth="3" strokeLinecap="round" />
          {/* a sticky flag on the edge of the page, level with the source line */}
          <rect x={link.x - 10} y={link.y - 12} width="30" height="24" rx="2" fill="#ffe94a" />
        </svg>
      ) : null}
    </div>
  );
}
