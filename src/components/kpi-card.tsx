import Link from "next/link";

export function KpiCard({ label, value, href, tone = "default" }: { label: string; value: number; href: string; tone?: "default" | "alert" }) {
  return (
    <Link href={href} className="panel block p-4 hover:bg-slate-surface">
      <p className={`text-3xl font-semibold ${tone === "alert" && value > 0 ? "text-danger" : "text-ink"}`}>{value}</p>
      <p className="mt-1 text-sm text-ink-soft">{label}</p>
    </Link>
  );
}
