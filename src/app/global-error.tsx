"use client";
import { useEffect } from "react";
import { reloadIfStale, reportError } from "@/lib/clientError";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { reportError(error); reloadIfStale(error); }, [error]);
  return (
    <html lang="ms"><body style={{ fontFamily: "system-ui, sans-serif", textAlign: "center", padding: "60px 20px" }}>
      <h1>Maaf, berlaku masalah</h1>
      <p>Ralat telah dicatat secara automatik. Sila cuba lagi.</p>
      {error.digest && <p style={{ fontSize: 12, color: "#666" }}>Kod rujukan: {error.digest}</p>}
      <button onClick={reset} style={{ padding: "10px 18px", marginRight: 8 }}>Cuba lagi</button>
      <a href="/lapor">Lapor masalah</a>
    </body></html>
  );
}
