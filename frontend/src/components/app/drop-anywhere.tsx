"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { leaveFiles } from "@/lib/dropped-files";

const UPLOAD = "/app/documents/upload";

function carriesFiles(event: DragEvent) {
  return Boolean(event.dataTransfer?.types.includes("Files"));
}

/** A file can be dropped on any page; it opens the upload page with the file in it. */
export function DropAnywhere() {
  const router = useRouter();
  const pathname = usePathname();
  const [over, setOver] = useState(false);
  // Entering a child fires before leaving its parent, so the two are counted.
  const depth = useRef(0);

  useEffect(() => {
    function onEnter(event: DragEvent) {
      if (!carriesFiles(event)) return;
      depth.current += 1;
      setOver(true);
    }
    function onLeave(event: DragEvent) {
      if (!carriesFiles(event)) return;
      depth.current = Math.max(0, depth.current - 1);
      if (depth.current === 0) setOver(false);
    }
    function onOver(event: DragEvent) {
      // Without this the browser would open the file instead.
      if (carriesFiles(event)) event.preventDefault();
    }
    function onDrop(event: DragEvent) {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      depth.current = 0;
      setOver(false);
      const files = Array.from(event.dataTransfer?.files ?? []);
      if (files.length === 0) return;
      leaveFiles(files);
      if (pathname !== UPLOAD) router.push(UPLOAD);
    }
    window.addEventListener("dragenter", onEnter);
    window.addEventListener("dragleave", onLeave);
    window.addEventListener("dragover", onOver);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragenter", onEnter);
      window.removeEventListener("dragleave", onLeave);
      window.removeEventListener("dragover", onOver);
      window.removeEventListener("drop", onDrop);
    };
  }, [pathname, router]);

  if (!over) return null;
  return (
    <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-veil p-6 backdrop-blur-sm">
      <p className="rounded-2xl bg-well px-10 py-8 font-display text-[1.75rem] text-well-ink shadow-lift">
        Drop to upload
      </p>
    </div>
  );
}
