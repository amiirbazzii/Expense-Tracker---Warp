"use client";

import { useEffect, useEffectEvent } from "react";

// The Android host asks the document before moving its WebView history.
// Keep registration order stable across renders with fresh close callbacks.
const layers: Array<() => void> = [];

function onBack(event: Event) {
  const dialog = document.querySelector<HTMLDialogElement>("dialog[open]");
  const close = layers.at(-1);
  if (!dialog && !close) return;
  event.preventDefault();
  if (dialog) dialog.close();
  else close?.();
}

export function useAndroidBack(open: boolean, onClose: () => void) {
  const dismiss = useEffectEvent(onClose);
  useEffect(() => {
    if (!open) return;
    const close = () => dismiss();
    layers.push(close);
    window.addEventListener("spendly:back", onBack);
    return () => {
      layers.splice(layers.indexOf(close), 1);
      if (!layers.length) window.removeEventListener("spendly:back", onBack);
    };
  }, [open]);
}
