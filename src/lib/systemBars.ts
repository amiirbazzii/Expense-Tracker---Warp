// The WebView stops at the system insets. Composite the same black scrim
// over the header color there, once per transition (never once per frame).
let sheets = 0;

export function syncSystemBars() {
  const style = getComputedStyle(document.documentElement);
  const base = style.getPropertyValue("--surface-raised").trim();
  const alpha = Number(style.getPropertyValue("--surface-overlay-alpha"));
  // The production CSS minifier shortens #ffffff to #fff.
  const hex = base.replace(/^#(.)(.)(.)$/, "#$1$1$2$2$3$3");
  if (!/^#[a-f\d]{6}$/i.test(hex)) return;
  const visible = (1 - alpha) ** sheets;
  const color = hex.replace(/[a-f\d]{2}/gi, channel =>
    Math.round(parseInt(channel, 16) * visible).toString(16).padStart(2, "0")
  );
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", color);
  window.spendlySmsPort?.postMessage(JSON.stringify({ action: "bars", color, temporary: sheets > 0 }));
}

export function addSheetScrim() {
  sheets++;
  syncSystemBars();
  return () => {
    sheets--;
    syncSystemBars();
  };
}
