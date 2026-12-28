"use client";

import { useState } from "react";
import Image from "next/image";
import { cn } from "@/lib/utils";

/*
 * One scanned delivery note, asked for in three ways. The note is made up; its
 * text is what the app's OCR reads from the picture (see OCR_TEXT).
 */
const items = [
  ["Olive oil, 5 L", "6", "41.50"],
  ["Plain flour, 16 kg", "4", "18.20"],
  ["Sea salt, 1 kg", "12", "2.10"],
  ["Tinned tomatoes, case", "10", "14.75"],
  ["Basmati rice, 10 kg", "3", "22.40"],
] as const;

const requests = [
  { id: "table", ask: "A table of every item, with quantity and price" },
  { id: "details", ask: "The supplier, the date and the total" },
  { id: "list", ask: "The three biggest costs, as a list" },
] as const;

type RequestId = (typeof requests)[number]["id"];

export function ExtractExample() {
  const [picked, setPicked] = useState<RequestId>("table");

  return (
    <div className="glass overflow-hidden text-light">
      <Image
        src="/sample-scan.webp"
        alt="The top of a scanned delivery note from Orchard Lane Foods, a made-up supplier"
        width={1100}
        height={1274}
        priority
        className="aspect-[1100/178] h-auto w-full object-cover object-top"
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
                  <th className="pb-2 font-medium">Item</th>
                  <th className="pb-2 pl-4 text-right font-medium">Quantity</th>
                  <th className="pb-2 pl-4 text-right font-medium">Price</th>
                </tr>
              </thead>
              <tbody className="numeric">
                {items.map(([name, quantity, price]) => (
                  <tr key={name} className="border-t border-light/10">
                    <td className="py-2 pr-3">{name}</td>
                    <td className="py-2 pl-4 text-right">{quantity}</td>
                    <td className="py-2 pl-4 text-right">{price}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
          {picked === "details" ? (
            <dl className="divide-y divide-light/10">
              {[
                ["Supplier", "Orchard Lane Foods"],
                ["Delivery date", "12 March 2027"],
                ["Total", "GBP 561.70"],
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
                ["Olive oil, 5 L", "249.00"],
                ["Tinned tomatoes, case", "147.50"],
                ["Plain flour, 16 kg", "72.80"],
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
