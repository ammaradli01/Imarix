"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { isStaleDeploy, reloadIfStale, reportError } from "@/lib/clientError";

export function ErrorView({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const stale = isStaleDeploy(error.message || "");
  const [path, setPath] = useState("");
  useEffect(() => { setPath(window.location.pathname); reportError(error); reloadIfStale(error); }, [error]);
  if (stale) return (
    <main className="main" style={{ maxWidth: 560, margin: "60px auto", textAlign: "center" }}>
      <h1 className="page">IMARIX telah dikemas kini</h1>
      <p className="sub">Halaman ini daripada versi lama. Muat semula halaman, kemudian cuba sekali lagi. Maklumat yang belum disimpan perlu diisi semula.</p>
      <button className="btn btn-pri mt-4" onClick={() => location.reload()}>Muat semula halaman</button>
    </main>
  );
  return (
    <main className="main" style={{ maxWidth: 560, margin: "60px auto", textAlign: "center" }}>
      <h1 className="page">Maaf, berlaku masalah</h1>
      <p className="sub">Ralat ini telah dicatat secara automatik untuk pasukan IMARIX. Tiada data anda hilang.</p>
      {error.digest && <p className="text-xs" style={{ color: "var(--mute)" }}>Kod rujukan: {error.digest}</p>}
      <div className="flex flex-wrap gap-2 justify-center mt-4">
        <button className="btn btn-pri" onClick={reset}>Cuba lagi</button>
        <Link className="btn" href={`/lapor?page=${encodeURIComponent(path)}${error.digest ? `&kod=${error.digest}` : ""}`}>Lapor masalah</Link>
        <Link className="btn" href="/app">Ke halaman utama</Link>
      </div>
    </main>
  );
}
