/** Carries an invitation through sign-in. It lives in this tab only, and never
 * in an address the server would log. */
const KEY = "docunexa.invite";

export function rememberInvite(token: string) {
  try {
    sessionStorage.setItem(KEY, token);
  } catch {
    // Storage is blocked: the link simply has to be opened again.
  }
}

export function pendingInvite() {
  try {
    return sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function forgetInvite() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Nothing was stored.
  }
}

/** Where to go once signed in. */
export function afterSignIn() {
  return pendingInvite() ? "/invite" : "/app";
}
