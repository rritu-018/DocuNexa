/**
 * Remembers in this browser that someone is signed in, so the public pages,
 * which are the same static files for everyone, can show the right links before
 * the API answers. It only picks links: the server checks every request itself.
 */
const KEY = "docunexa:signed-in";

/** Runs in <head>, before the first paint: sets the theme and the hint. */
export const BEFORE_PAINT = `(function(){try{var d=document.documentElement;if(localStorage.getItem('theme')==='light')d.classList.remove('dark');if(localStorage.getItem('${KEY}')==='1')d.setAttribute('data-signed-in','');}catch(e){}})();`;

export function isMarkedSignedIn() {
  return document.documentElement.hasAttribute("data-signed-in");
}

export function markSignedIn(signedIn: boolean) {
  document.documentElement.toggleAttribute("data-signed-in", signedIn);
  try {
    if (signedIn) localStorage.setItem(KEY, "1");
    else localStorage.removeItem(KEY);
  } catch {
    // Storage is blocked: the check on the next page load still works.
  }
}
