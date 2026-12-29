"use client";

import { useState, useLayoutEffect, type RefObject } from "react";

interface UsePopoverPositionOptions {
  isOpen: boolean;
  wrapperRef: RefObject<HTMLDivElement | null>;
  popoverRef: RefObject<HTMLDivElement | null>;
  popoverWidth: number;
}

export function usePopoverPosition({
  isOpen,
  wrapperRef,
  popoverRef,
  popoverWidth,
}: UsePopoverPositionOptions) {
  const [popoverStyle, setPopoverStyle] = useState<React.CSSProperties>({});

  useLayoutEffect(() => {
    if (!isOpen) return;

    const popoverElement = popoverRef.current;

    const updatePosition = () => {
      if (!wrapperRef.current) return;

      const triggerRect = wrapperRef.current.getBoundingClientRect();
      const popoverHeight = popoverElement?.offsetHeight || 400;
      const viewportWidth = window.innerWidth;
      const viewportHeight = window.innerHeight;
      const margin = 8;
      const width = Math.min(popoverWidth, viewportWidth - 2 * margin);
      const maxHeight = viewportHeight - 2 * margin;
      const below = triggerRect.bottom + 4;
      const above = triggerRect.top - 4 - popoverHeight;
      // Center in the viewport when neither side fits (common in a sheet).
      const top = below + popoverHeight <= viewportHeight - margin
        ? below
        : above >= margin ? above : Math.max(margin, (viewportHeight - popoverHeight) / 2);

      const start = document.documentElement.dir === "rtl" ? triggerRect.right - width : triggerRect.left;
      setPopoverStyle({
        position: "fixed",
        zIndex: 50,
        width,
        maxHeight,
        overflowY: "auto",
        overscrollBehavior: "contain",
        left: Math.max(margin, Math.min(start, viewportWidth - width - margin)),
        top,
      });
    };

    updatePosition();

    const rafId = requestAnimationFrame(() => {
      requestAnimationFrame(updatePosition);
    });

    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [isOpen, wrapperRef, popoverRef, popoverWidth]);

  return { popoverStyle };
}
