/** Angka besar dalam kotak: saiz huruf mengecil ikut panjang amaun supaya sentiasa muat dalam kotak. */
export function BoxAmount({ value, max = 28, color = "var(--pri2)" }: { value: string | number; max?: number; color?: string }) {
  const s = String(value);
  return (
    <div className="serif box-amt" style={{ color, fontSize: `min(${max}px, calc(100cqi / ${Math.max(s.length, 4) * 0.55}))` }}>{s}</div>
  );
}
