import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DashboardFilterSheet } from "@/features/dashboard/components/DashboardFilterSheet";
import { emptyFilters } from "@/features/dashboard/filters";

jest.mock("@/contexts/SettingsContext", () => ({ useSettings: () => ({ settings: null }) }));
jest.mock("@/components/CustomDatePicker", () => ({
  CustomDatePicker: ({
    label,
    value,
    onChange,
  }: {
    label: string;
    value: string;
    onChange: (day: string) => void;
  }) => (
    <input aria-label={label} value={value} onChange={(event) => onChange(event.target.value)} />
  ),
}));

const today = new Date(2026, 11, 19).getTime();
const rows = [
  { title: "Lunch", category: ["Food"], for: "Personal", amount: 20, date: today },
  { title: "Taxi", category: ["Transport"], for: ["Work"], amount: 70, date: today },
  {
    title: "Rent",
    category: ["Home"],
    for: ["Family"],
    amount: 90,
    date: new Date(2026, 10, 6).getTime(),
  },
  { category: ["Failed"], amount: 5, date: today, syncStatus: "failed" },
  { category: ["Card Transfer"], for: ["Hidden"], amount: 9, date: today },
];

function setup(overrides: Partial<React.ComponentProps<typeof DashboardFilterSheet>> = {}) {
  const props: React.ComponentProps<typeof DashboardFilterSheet> = {
    open: true,
    mode: "expenses",
    calendar: "gregorian",
    currency: "USD",
    today,
    onApply: jest.fn(),
    onClose: jest.fn(),
    rows,
    initial: emptyFilters,
    ...overrides,
  };
  const { rerender } = render(<DashboardFilterSheet {...props} />);
  return {
    ...props,
    user: userEvent.setup(),
    reopen() {
      rerender(<DashboardFilterSheet {...props} open={false} />);
      rerender(<DashboardFilterSheet {...props} />);
    },
  };
}

const button = (name: string) => screen.getByRole("button", { name });

describe("DashboardFilterSheet", () => {
  it("combines multiple categories and people with search and inclusive amount bounds", async () => {
    const { user, onApply, onClose } = setup();
    expect(screen.getByRole("group", { name: /Category/ })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: /For/ })).toBeInTheDocument();
    expect(screen.getByText("2 results")).toBeInTheDocument();
    expect(screen.queryByText("Failed")).not.toBeInTheDocument();
    expect(screen.queryByText("Hidden")).not.toBeInTheDocument();
    for (const name of ["Food", "Transport", "Personal", "Work"]) {
      await user.click(button(name));
      expect(button(name)).toHaveAttribute("aria-pressed", "true");
    }
    await user.type(screen.getByLabelText("Minimum amount"), "۲۰");
    await user.type(screen.getByLabelText("Maximum amount"), "70");
    expect(screen.getByText("$90")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Search transactions"), " taxi ");
    expect(screen.getByText("1 result")).toBeInTheDocument();
    expect(screen.getByText("$70")).toBeInTheDocument();
    await user.click(button("Apply filters"));
    expect(onApply).toHaveBeenCalledWith(
      expect.objectContaining({
        datePreset: "thisMonth",
        categories: ["Food", "Transport"],
        forValues: ["Personal", "Work"],
        minAmount: 20,
        maxAmount: 70,
        query: "taxi",
      }),
    );
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("hides people for income and searches the source and notes", async () => {
    const { user } = setup({
      mode: "income",
      rows: [{ source: "Acme", notes: "Bonus", category: "Pay", amount: 30, date: today }],
    });
    expect(screen.queryByText("For")).not.toBeInTheDocument();
    await user.type(screen.getByLabelText("Search transactions"), "BONUS");
    expect(screen.getByText("$30")).toBeInTheDocument();
  });

  it("refreshes suggestions when the draft period changes and retains removable selections", async () => {
    const { user } = setup();
    expect(screen.queryByText("Home")).not.toBeInTheDocument();
    await user.click(button("Food"));
    await user.click(button("Last month"));
    expect(button("Last month")).toHaveAttribute("aria-pressed", "true");
    expect(button("Home")).toBeInTheDocument();
    expect(screen.queryByText("Transport")).not.toBeInTheDocument();
    expect(screen.getByText("0 results")).toBeInTheDocument();
    await user.click(button("Food"));
    expect(screen.getByText("$90")).toBeInTheDocument();
  });

  it("discards uncommitted edits on close and resets every field without applying", async () => {
    const { user, reopen, onClose, onApply } = setup({
      initial: {
        datePreset: "allTime",
        categories: ["Food", "Transport"],
        forValues: ["Work"],
        query: "taxi",
        maxAmount: 100,
      },
    });
    await user.click(button("Reset"));
    expect(button("Food")).toHaveAttribute("aria-pressed", "false");
    expect(button("This month")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("Search transactions")).toHaveValue("");
    expect(screen.getByLabelText("Maximum amount")).toHaveValue("");
    expect(onApply).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    await user.click(button("Close"));
    reopen();
    expect(button("Transport")).toHaveAttribute("aria-pressed", "true");
    expect(button("Work")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("Search transactions")).toHaveValue("taxi");
  });

  it("keeps custom dates separate from the month reached with the report arrows", async () => {
    const { user, onApply } = setup({
      initial: { datePreset: "month", start: new Date(2026, 10, 1).getTime(), categories: [] },
    });
    await user.click(button("Custom"));
    const start = () => screen.getByLabelText("Select start date");
    const end = () => screen.getByLabelText("Select end date");
    expect(start()).toHaveValue("");
    fireEvent.change(start(), { target: { value: "2026-12-18" } });
    fireEvent.change(end(), { target: { value: "2026-12-19" } });
    await user.click(button("November 2026"));
    expect(screen.getByText("$90")).toBeInTheDocument();
    await user.click(button("Custom"));
    expect(start()).toHaveValue("2026-12-18");
    expect(end()).toHaveValue("2026-12-19");
    await user.click(button("Apply filters"));
    expect(onApply).toHaveBeenCalledWith(expect.objectContaining({
      datePreset: "custom",
      start: new Date(2026, 11, 18).getTime(),
      end: new Date(2026, 11, 20).getTime() - 1,
    }));
  });

  it("blocks reversed amounts and incomplete or reversed dates, then saves the full local day", async () => {
    const { user, onApply } = setup();
    await user.type(screen.getByLabelText("Minimum amount"), "80");
    await user.type(screen.getByLabelText("Maximum amount"), "70");
    expect(button("Apply filters")).toBeDisabled();
    await user.clear(screen.getByLabelText("Minimum amount"));
    await user.click(button("Custom"));
    const change = (key: string, value: string) =>
      fireEvent.change(screen.getByLabelText(`Select ${key} date`), { target: { value } });
    change("start", "2026-12-19");
    expect(button("Apply filters")).toBeDisabled();
    change("end", "2026-12-18");
    expect(button("Apply filters")).toBeDisabled();
    change("end", "2026-12-19");
    expect(screen.getByLabelText("Select start date")).toHaveValue("2026-12-19");
    await user.click(button("Apply filters"));
    expect(onApply).toHaveBeenCalledWith(
      expect.objectContaining({
        start: today,
        end: new Date(2026, 11, 19, 23, 59, 59, 999).getTime(),
      }),
    );
  });
});
