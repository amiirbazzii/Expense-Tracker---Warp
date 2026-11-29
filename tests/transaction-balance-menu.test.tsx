import { describe, expect, jest, test } from "@jest/globals";
import { render, screen } from "@testing-library/react";
import { TransactionBalanceMenuRow } from "../src/components/cards/TransactionBalanceMenuRow";
import { DropdownMenu } from "../src/components/DropdownMenu";

jest.mock("@/contexts/SettingsContext", () => ({
  useSettings: () => ({ settings: { currency: "IRR" } }),
}));

describe("TransactionBalanceMenuRow", () => {
  test("shows a labelled, formatted balance", () => {
    render(<TransactionBalanceMenuRow balance={169_000} />);

    expect(screen.getByText("Balance after transaction")).toBeInTheDocument();
    expect(screen.getByText("169,000 T")).toBeInTheDocument();
  });

  test("renders nothing for transactions outside the recent window", () => {
    const { container } = render(<TransactionBalanceMenuRow />);

    expect(container).toBeEmptyDOMElement();
  });
});

describe("DropdownMenu transaction padding", () => {
  test("removes the outer right inset from transaction menus", () => {
    const { container } = render(
      <DropdownMenu isOpen flushRight>
        <button>Edit</button>
      </DropdownMenu>,
    );

    expect(container.firstElementChild).not.toHaveClass("pr-3");
  });
});
