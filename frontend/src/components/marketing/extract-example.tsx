"use client";

import { useState } from "react";
import Image from "next/image";
import { cn } from "@/lib/utils";

/*
 * One scanned EMI statement, asked for in three ways. The lender and borrower
 * are made up; the figures are a worked-out loan schedule and match what the
 * app's OCR reads from the picture (see OCR_TEXT).
 */
const instalments = [
  ["05 Aug 2026", "80,896.22", "42,000.00"],
  ["05 Sep 2026", "81,604.06", "41,292.16"],
  ["05 Oct 2026", "82,318.10", "40,578.12"],
  ["05 Nov 2026", "83,038.38", "39,857.84"],
  ["05 Dec 2026", "83,764.97", "39,131.25"],
] as const;

const requests = [
  { id: "table", ask: "Every EMI, split into principal and interest" },
  { id: "details", ask: "Borrower, loan account and outstanding balance" },
  { id: "list", ask: "Totals paid in this period, as a list" },
] as const;

type RequestId = (typeof requests)[number]["id"];

export function ExtractExample() {
  const [picked, setPicked] = useState<RequestId>("table");

  return (
    <div className="glass overflow-hidden text-light">
      <Image
        src="/emi-statement.webp"
        alt="The top of a scanned EMI statement from Calder Ridge Capital Limited, a made-up lender"
        width={1100}
        height={1274}
        priority
        className="aspect-[1100/146] h-auto w-full object-cover object-top"
      />
      <div role="group" aria-label="Pick a request" className="px-3 pt-3">
        {requests.map((request) => {
          const on = request.id === picked;
          return (
            <button
              key={request.id}
              type="button"
              aria-pressed={on}
              onClick={() => setPicked(request.id)}
              className={cn(
                "flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-[15px] outline-offset-[-2px] transition-colors focus-visible:outline-2 focus-visible:outline-light active:bg-light/15",
                on ? "bg-light/10 font-medium text-light" : "text-light/75 hover:bg-light/5 hover:text-light",
              )}
            >
              <span
                aria-hidden
                className={cn(
                  "size-3.5 shrink-0 rounded-full border",
                  on ? "border-[4px] border-(--logo-line)" : "border-light/50",
                )}
              />
              {request.ask}
            </button>
          );
        })}
      </div>

      <div aria-live="polite" className="px-6 pb-6 pt-4 sm:min-h-[246px]">
        <div key={picked} className="settle">
          {picked === "table" ? (
            <table className="w-full text-[15px]">
              <thead>
                <tr className="text-left text-[14px] text-light/70">
                  <th className="pb-2 font-medium">Due date</th>
                  <th className="pb-2 pl-4 text-right font-medium">Principal</th>
                  <th className="pb-2 pl-4 text-right font-medium">Interest</th>
                </tr>
              </thead>
              <tbody className="numeric">
                {instalments.map(([due, principal, interest]) => (
                  <tr key={due} className="border-t border-light/10">
                    <td className="py-2 pr-3">{due}</td>
                    <td className="py-2 pl-4 text-right">{principal}</td>
                    <td className="py-2 pl-4 text-right">{interest}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
          {picked === "details" ? (
            <dl className="divide-y divide-light/10">
              {[
                ["Borrower", "Example Logistics Private Limited"],
                ["Loan account", "TL-4407-219356"],
                ["Outstanding balance", "INR 43,88,378.27"],
              ].map(([label, value]) => (
                <div key={label} className="py-3 first:pt-0">
                  <dt className="text-[14px] text-light/70">{label}</dt>
                  <dd className="numeric mt-0.5 text-[20px] font-medium">{value}</dd>
                </div>
              ))}
            </dl>
          ) : null}
          {picked === "list" ? (
            <ol className="divide-y divide-light/10">
              {[
                ["Principal repaid", "4,11,621.73"],
                ["Interest paid", "2,02,859.37"],
                ["Total EMI paid", "6,14,481.10"],
              ].map(([name, amount], index) => (
                <li key={name} className="numeric flex items-baseline gap-4 py-3.5 text-[18px] first:pt-1">
                  <span className="text-light/70">{index + 1}</span>
                  <span className="flex-1">{name}</span>
                  <span className="font-medium">{amount}</span>
                </li>
              ))}
            </ol>
          ) : null}
        </div>
      </div>
    </div>
  );
}
