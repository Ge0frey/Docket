// The payday wall: month grids of day dots, weeks starting Monday. A day is lit only for a payment
// found on Solana (ticked on SC2, checked on SC5); "pending" days are outlined while checks run.
import { MONTHS, monthsIn } from "@/lib/period";

export interface WallDay {
  date: string; // YYYY-MM-DD (UTC)
  state: "paid" | "pending";
}

interface Props {
  from: string;
  to: string;
  days: WallDay[];
  variant: "full" | "strip";
  label: string;
  landing?: boolean;
  live?: boolean;
  monthTotals?: Record<string, string>; // "YYYY-MM" → formatted amount (full variant)
}

export function PaydayWall({ from, to, days, variant, label, landing, live, monthTotals }: Props) {
  const byDate = new Map<string, WallDay["state"]>();
  for (const d of days) if (byDate.get(d.date) !== "paid") byDate.set(d.date, d.state);
  let n = 0;
  const cls = ["wall", variant === "strip" ? "wall--strip" : "", landing ? "is-landing" : "", live ? "is-live" : ""].filter(Boolean).join(" ");
  return (
    <div className={cls} role="img" aria-label={label}>
      {monthsIn(from, to).map(([y, m]) => {
        const first = new Date(Date.UTC(y, m, 1)).getUTCDay();
        const lead = (first + 6) % 7;
        const count = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
        const cells: React.ReactNode[] = [];
        if (variant === "full") "MTWTFSS".split("").forEach((w, i) => cells.push(<span key={`w${i}`} className="is-wd" aria-hidden="true">{w}</span>));
        for (let b = 0; b < lead; b++) cells.push(<span key={`b${b}`} className="is-blank" />);
        for (let d = 1; d <= count; d++) {
          const date = `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
          const state = byDate.get(date);
          if (state) {
            const i = n++;
            cells.push(
              <span key={date} className={state === "paid" ? "is-paid" : "is-pending"} style={{ "--i": i } as React.CSSProperties} title={`Payment on ${d} ${MONTHS[m]} ${y}`}>
                {d}
              </span>,
            );
          } else cells.push(<span key={date} />);
        }
        for (let t = lead + count; t < 42; t++) cells.push(<span key={`t${t}`} className="is-blank" />);
        const ym = `${y}-${String(m + 1).padStart(2, "0")}`;
        return (
          <div className="wall__month" key={ym}>
            <p className="wall__name">{MONTHS[m]}</p>
            <div className="wall__days">{cells}</div>
            {variant === "full" && <p className={`wall__amt${monthTotals?.[ym] ? "" : " is-none"}`}>{monthTotals?.[ym] ?? "—"}</p>}
          </div>
        );
      })}
    </div>
  );
}
