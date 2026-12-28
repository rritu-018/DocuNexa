/** The demo needs DOCUNEXA_DEMO_ENABLED on the API too, so production opts in. */
export const DEMO_ENABLED =
  process.env.NEXT_PUBLIC_DOCUNEXA_DEMO === "1" || process.env.NODE_ENV === "development";
