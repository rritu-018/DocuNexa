/** Who runs this site. Set when the site is built; nothing is shown for a
 * value that is missing, because an invented contact is worse than none. */
export const SITE_URL = "https://docunexa.io";
export const SUPPORT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL?.trim() || null;
export const OPERATOR_NAME = process.env.NEXT_PUBLIC_OPERATOR_NAME?.trim() || null;
/** Set together with SMTP_HOST on the server. */
export const EMAIL_ENABLED = process.env.NEXT_PUBLIC_EMAIL_ENABLED === "1";
/** Vercel Web Analytics and Speed Insights. Copies hosted elsewhere measure nobody. Server only. */
export const ANALYTICS_ENABLED = process.env.VERCEL === "1";
