import Image from "next/image";

/** The valley at dusk behind the top of the Home page. It fades into the page below. */
export function Desk({ children }: { children: React.ReactNode }) {
  return (
    <section className="on-dusk relative isolate">
      <div className="absolute inset-x-0 bottom-20 top-0 -z-10 overflow-hidden">
        <Image
          src="/dusk-valley.webp"
          alt=""
          fill
          priority
          sizes="100vw"
          className="object-cover object-[50%_32%]"
        />
        <div className="desk-fog absolute inset-0" />
      </div>
      <div className="mx-auto w-full max-w-[1160px] px-4 pt-24 sm:px-6 sm:pt-28 lg:px-10">{children}</div>
    </section>
  );
}
