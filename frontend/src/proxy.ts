import { NextResponse, type NextRequest } from "next/server";

// Tells the API which visitor a sign-in request comes from, so rate limits
// apply per visitor. The API only believes it together with the shared secret.
export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.delete("x-docunexa-client-ip");
  headers.delete("x-docunexa-proxy-secret");

  const secret = process.env.DOCUNEXA_PROXY_SECRET;
  // Vercel sets this header itself; visitors cannot forge it there.
  const ip = process.env.VERCEL === "1" ? request.headers.get("x-real-ip") : null;
  if (secret && ip) {
    headers.set("x-docunexa-client-ip", ip);
    headers.set("x-docunexa-proxy-secret", secret);
  }
  return NextResponse.next({ request: { headers } });
}

// Uploads are left out on purpose: their bodies are too large for a proxy.
export const config = {
  matcher: ["/api/v1/auth/:path*", "/api/v1/demo/:path*", "/api/v1/invites/:path*"],
};
