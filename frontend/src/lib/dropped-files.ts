/**
 * Files dropped anywhere in the app wait here until the upload page takes them.
 * A File cannot travel in a URL, and this module outlives the page change.
 */
export const FILES_DROPPED = "docunexa:files-dropped";

let waiting: File[] = [];

export function leaveFiles(files: File[]) {
  waiting = files;
  window.dispatchEvent(new Event(FILES_DROPPED));
}

export function takeFiles() {
  const files = waiting;
  waiting = [];
  return files;
}
