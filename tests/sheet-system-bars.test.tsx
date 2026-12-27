import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { useState } from "react";
import { BottomSheet } from "@/components/BottomSheet";
import { applyTheme, ThemeProvider } from "@/contexts/ThemeContext";

const theme = document.createElement("style");
const meta = document.createElement("meta");
const postMessage = jest.fn();

function connect() {
  window.spendlySmsPort = { postMessage } as unknown as MessagePort;
  fireEvent(window, new Event("spendly:sms-ready"));
}

function expectBars(color: string, temporary: boolean) {
  expect(meta.content).toBe(color);
  expect(JSON.parse(postMessage.mock.lastCall![0])).toEqual({ action: "bars", color, temporary });
}

beforeEach(() => {
  theme.textContent = `
    :root { --surface-raised: #fff; --surface-overlay-alpha: .8; }
    :root[data-theme="dark"] { --surface-raised: #1A1A1A; --surface-overlay-alpha: .85; }
  `;
  meta.name = "theme-color";
  document.head.append(theme, meta);
  postMessage.mockClear();
});

afterEach(() => {
  cleanup();
  delete window.spendlySmsPort;
  document.documentElement.removeAttribute("data-theme");
  meta.remove();
  theme.remove();
});

function Sheets({ count }: { count: number }) {
  return (
    <ThemeProvider>
      <BottomSheet open={count > 0} onClose={() => {}}>First</BottomSheet>
      <BottomSheet open={count > 1} onClose={() => {}}>Second</BottomSheet>
    </ThemeProvider>
  );
}

it("dims both system bars across stacked sheets, then restores the latest theme", () => {
  connect();
  const view = render(<Sheets count={0} />);
  expectBars("#ffffff", false);
  view.rerender(<Sheets count={1} />);
  expectBars("#333333", true);
  view.rerender(<Sheets count={2} />);
  expectBars("#0a0a0a", true);
  view.rerender(<Sheets count={1} />);
  expectBars("#333333", true);
  act(() => applyTheme("dark"));
  expectBars("#040404", true);
  view.unmount();
  expectBars("#1a1a1a", false);
});

it("applies a scrim when the port arrives late and restores the bars on Android Back", () => {
  function Review() {
    const [open, setOpen] = useState(true);
    return <BottomSheet open={open} onClose={() => setOpen(false)}>Review</BottomSheet>;
  }
  render(<ThemeProvider><Review /></ThemeProvider>);
  expect(meta.content).toBe("#333333");
  connect();
  expectBars("#333333", true);
  fireEvent(window, new Event("spendly:back", { cancelable: true }));
  expectBars("#ffffff", false);
  expect(postMessage).toHaveBeenCalledTimes(2);
});
