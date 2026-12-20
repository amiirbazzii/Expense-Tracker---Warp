import { memo } from "react";
import moment from "jalali-moment";

const range = /^(\d{4}-\d{2}-\d{2}) – (\d{4}-\d{2}-\d{2})$/;

function periodLabel(period: string, fa: boolean, short: boolean) {
  const dates = range.exec(period);
  if (!dates) return period;
  const [, start, end] = dates;
  // Stored scopes contain dates but no calendar identifier.
  const jalali = start >= "1300" && start < "1500";
  const format = jalali ? "jYYYY-jMM-jDD" : "YYYY-MM-DD";
  const from = moment.utc(start, format);
  const to = moment.utc(end, format);
  if (from.format(format) !== start || to.format(format) !== end || end < start)
    return period;
  const fullMonth =
    start.endsWith("-01") &&
    start.slice(0, 7) === end.slice(0, 7) &&
    to.clone().add(1, "day").format(format).endsWith("-01");
  const formatter = new Intl.DateTimeFormat(fa ? "fa-IR" : "en-US", {
    calendar: jalali ? "persian" : "gregory",
    timeZone: "UTC",
    year: "numeric",
    month: fullMonth && !short ? "long" : "short",
    day: fullMonth ? undefined : "numeric",
  });
  return formatter.formatRange(from.toDate(), to.toDate());
}

// Saved answers keep the scope on the first line for follow-up questions.
// Only change its presentation, including for conversations already in history.
function AnswerText({ answer }: { answer: string }) {
  const [scope, ...lines] = answer.split("\n");
  const parts = scope.split(" · ");
  const dates = parts.filter((part) => range.test(part));
  if (
    !lines.length ||
    (!dates.length && !["All time", "کل تاریخچه"].includes(parts[0]))
  ) {
    return (
      <p dir="auto" className="whitespace-pre-line leading-relaxed">
        {answer}
      </p>
    );
  }

  const fa = /[\u0600-\u06ff]/.test(lines.join(" "));
  const comparison = dates.length === 2;
  // A period comparison already names the two dates in its result lines.
  const datedRows =
    comparison && dates.every((date, i) => lines[i]?.startsWith(date + " "));
  const missing = fa ? "تراکنشی پیدا نشد." : "No matching transactions.";
  const empty =
    datedRows &&
    lines.length === 3 &&
    lines[2] ===
      (fa
        ? "برای مقایسه، اطلاعات کافی ندارم."
        : "Insufficient data to compare.") &&
    dates.every(
      (date, i) =>
        lines[i] === date + " (0) · " + missing ||
        lines[i] === date + " · " + missing,
    );
  const labels = parts.filter((part) => !range.test(part));
  const subject = datedRows
    ? [labels.slice(0, 2).join(" "), ...labels.slice(2)]
    : labels;
  const period =
    datedRows && !empty
      ? ""
      : dates
          .map((date) => periodLabel(date, fa, comparison))
          .join(fa ? " و " : " vs ");

  return (
    <div
      dir={fa ? "rtl" : "ltr"}
      style={fa ? { direction: "rtl", textAlign: "right" } : undefined}
      className={`space-y-1 leading-relaxed text-pretty tabular-nums ${fa ? "**:font-persian!" : ""}`}
    >
      <p className="text-[13px] leading-5 text-ink-secondary">
        {[...subject, period].filter(Boolean).join(" · ")}
      </p>
      {empty ? (
        <p>
          {fa
            ? "در هیچ‌کدام از این دو بازه تراکنشی پیدا نشد."
            : "No matching transactions in either period."}
        </p>
      ) : (
        lines.map((line, index) => (
          <ResultLine key={index} line={line} fa={fa} />
        ))
      )}
    </div>
  );
}

function ResultLine({ line, fa }: { line: string; fa: boolean }) {
  const [title, ...values] = line.split(" · ");
  if (!values.length) return <p>{line}</p>;
  const count = values.length === 1 ? title.match(/ \((\d+)\)$/) : null;
  const label = count ? title.slice(0, count.index) : title;
  return (
    <p>
      <bdi>{periodLabel(label, fa, true)}</bdi>
      {values.map((value, index) => (
        <span key={index}>
          {" · "}
          {/^[€£$]?-?[\d,.]+(?: T)?$/.test(value) ? (
            <strong className="font-semibold">
              <bdi dir="ltr">{value}</bdi>
            </strong>
          ) : (
            <bdi>{value}</bdi>
          )}
        </span>
      ))}
      {count && count[1] !== "0" && (
        <span className="whitespace-nowrap text-[13px] text-ink-secondary">
          {" · "}
          {fa
            ? Number(count[1]).toLocaleString("fa-IR") + " تراکنش"
            : count[1] + (count[1] === "1" ? " transaction" : " transactions")}
        </span>
      )}
    </p>
  );
}

export default memo(AnswerText);
