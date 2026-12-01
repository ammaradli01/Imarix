"use client";
import Link from "next/link";
import { useEffect } from "react";
import { logClientError } from "@/lib/report";

export function ErrorView({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { logClientError(window.location.pathname, error.message, error.digest, error.stack); }, [error]);
  return (
    <main className="main" style={{ maxWidth: 560, margin: "60px auto", textAlign: "center" }}>
      <h1 className="page">Maaf, berlaku masalah</h1>
      <p className="sub">Ralat ini telah dicatat secara automatik untuk pasukan IMARIX. Tiada data anda hilang.</p>
      {error.digest && <p className="text-xs" style={{ color: "var(--mute)" }}>Kod rujukan: {error.digest}</p>}
      <div className="flex flex-wrap gap-2 justify-center mt-4">
        <button className="btn btn-pri" onClick={reset}>Cuba lagi</button>
        <Link className="btn" href={`/lapor?page=${encodeURIComponent(typeof window !== "undefined" ? window.location.pathname : "")}${error.digest ? `&kod=${error.digest}` : ""}`}>Lapor masalah</Link>
        <Link className="btn" href="/app">Ke halaman utama</Link>
      </div>
    </main>
  );
}
