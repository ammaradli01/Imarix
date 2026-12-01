"use client";
/** Ralat akibat halaman daripada versi lama selepas kemas kini sistem. */
export const isStaleDeploy = (m: string) => /Server Action|older or newer deployment|unexpected response was received|ChunkLoadError|Loading chunk/i.test(m);

export function reportError(error: Error & { digest?: string }) {
  try {
    fetch("/api/log-error", { method: "POST", headers: { "content-type": "application/json" }, keepalive: true,
      body: JSON.stringify({ page: location.pathname, message: error.message, digest: error.digest, stack: error.stack }) }).catch(() => {});
  } catch { /* abaikan */ }
}

/** Muat semula sekali sahaja (elak gelung) jika halaman daripada versi lama. */
export function reloadIfStale(error: Error): boolean {
  if (!isStaleDeploy(error.message || "")) return false;
  try {
    const k = "imx-reload", last = Number(sessionStorage.getItem(k) || 0);
    if (Date.now() - last < 30_000) return false;
    sessionStorage.setItem(k, String(Date.now()));
  } catch { return false; }
  location.reload();
  return true;
}
