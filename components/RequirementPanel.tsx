// F16: the request's requirement against a statement's lines. One bar per 30-day block, the
// requested minimum as a dashed line, and one sentence with the result. Docket's analysis.
import type { Currency } from "@/lib/statement";
import { dayMonth, money } from "@/lib/format";
import { requirementPhrase, type RequirementResult, type StatementRequest } from "@/lib/request";

export function RequirementPanel({
  result,
  request,
  currency,
  viewer,
}: {
  result: RequirementResult;
  request: StatementRequest;
  currency: Currency;
  viewer: "earner" | "reader";
}) {
  const values = result.blocks.map((b) => Number(b.value));
  const min = Number(result.min);
  const top = Math.max(min, ...values) * 1.15 || 1;
  const pct = (v: number) => `${Math.min(100, (v / top) * 100).toFixed(1)}%`;
  const short = (Number(result.min) - Number(result.average)).toFixed(2);
  const avg = money(result.average, currency);
  const asked = money(result.min, currency);

  const sentence =
    viewer === "reader"
      ? result.meets
        ? `Meets the request: average ${avg} per 30 days; it asks for at least ${asked}.`
        : `Doesn't meet the request: average ${avg} per 30 days; it asks for at least ${asked}.`
      : result.meets
        ? `Your ticked income meets the request: average ${avg} per 30 days; it asks for at least ${asked}.`
        : `Short of the request by ${money(short, currency)} per 30 days: average ${avg}; it asks for at least ${asked}. You can still issue it, and the reader sees the same result.`;

  return (
    <section className="requirement" aria-label="The request's requirement">
      <p className="requirement__ask">
        &ldquo;{request.label}&rdquo; asks for {requirementPhrase(request, currency)}.
      </p>
      <div
        className="bars"
        role="img"
        aria-label={result.blocks.map((b) => `${dayMonth(b.from)} to ${dayMonth(b.to)}: ${money(b.value, currency)}${b.below ? ", below the minimum" : ""}`).join("; ")}
      >
        {result.blocks.map((b) => (
          <span key={b.from} className={`bars__bar${b.below ? " is-below" : ""}`} style={{ height: pct(Number(b.value)) }} />
        ))}
        <span className="bars__line" style={{ bottom: pct(min) }} aria-hidden="true">
          <span>{asked}</span>
        </span>
      </div>
      <div className="bars__labels" aria-hidden="true">
        {result.blocks.map((b) => (
          <p key={b.from}>
            <span className="muted">{dayMonth(b.from)} – {dayMonth(b.to)}</span>
            <b className={b.below ? "is-below" : undefined}>{money(b.value, currency)}</b>
          </p>
        ))}
      </div>
      <p className={`requirement__result ${result.meets ? "is-meets" : "is-short"}`} role="status">
        {sentence}
      </p>
      <p className="label-analysis">Docket&apos;s analysis</p>
    </section>
  );
}
