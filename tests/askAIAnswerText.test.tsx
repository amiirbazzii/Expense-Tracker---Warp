import { render, screen } from "@testing-library/react";
import AnswerText from "@/app/ask-ai/AnswerText";

test("separates the amount, transaction count and full month in saved answers", () => {
  render(
    <AnswerText
      answer={"2026-12-01 – 2026-12-31 · Coffee\nTotal expenses (4) · $24"}
    />,
  );
  expect(screen.getByText("Coffee · December 2026")).toBeInTheDocument();
  expect(screen.getByText("$24").closest("strong")).toBeInTheDocument();
  expect(screen.getByText(/4 transactions/)).toBeInTheDocument();
});

test("keeps Persian answers right to left and formats Jalali months", () => {
  render(
    <AnswerText
      answer={"1405-09-01 – 1405-09-30 · قهوه\nجمع هزینه (4) · 240,000 T"}
    />,
  );
  expect(screen.getByText(/آذر/).closest('[dir="rtl"]')).toBeInTheDocument();
  expect(screen.getByText(/۴ تراکنش/)).toBeInTheDocument();
  expect(screen.getByText("240,000 T")).toHaveAttribute("dir", "ltr");
});

const november = "2026-11-01 – 2026-11-30";
const december = "2026-12-01 – 2026-12-31";

test("summarizes an empty comparison without repeating the dates or zero counts", () => {
  const { container } = render(
    <AnswerText
      answer={[
        `Total · expenses · ${november} · ${december}`,
        `${november} (0) · No matching transactions.`,
        `${december} (0) · No matching transactions.`,
        "Insufficient data to compare.",
      ].join("\n")}
    />,
  );
  expect(
    screen.getByText("Total expenses · Nov 2026 vs Dec 2026"),
  ).toBeInTheDocument();
  expect(
    screen.getByText("No matching transactions in either period."),
  ).toBeInTheDocument();
  expect(container.querySelectorAll("p")).toHaveLength(2);
  expect(container.querySelector("strong")).toBeNull();
});

test("keeps a recorded zero distinct from a period without matches", () => {
  render(
    <AnswerText
      answer={[
        `Total · expenses · ${november} · ${december} · Coffee`,
        `${november} (0) · No matching transactions.`,
        `${december} (1) · $0`,
        "Insufficient data to compare.",
      ].join("\n")}
    />,
  );
  expect(screen.getByText("Total expenses · Coffee")).toBeInTheDocument();
  expect(screen.getByText("Nov 2026").closest("p")).toHaveTextContent(
    "No matching transactions.",
  );
  expect(screen.getByText("Dec 2026").closest("p")).toHaveTextContent(
    "$0 · 1 transaction",
  );
  expect(screen.getByText("Insufficient data to compare.")).toBeInTheDocument();
});
