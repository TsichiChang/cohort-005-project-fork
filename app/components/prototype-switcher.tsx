/**
 * PROTOTYPE SWITCHER — reusable floating bottom-center bar for UI prototypes.
 *
 * Cycles variants via URL search param `?variant=`, supports ← / → arrow keys
 * (when not typing in an input/textarea/contenteditable), and is hidden in
 * production builds.
 */

import * as React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

export interface PrototypeVariantOption<T extends string = string> {
  key: T;
  name?: string;
}

interface PrototypeSwitcherProps<T extends string = string> {
  variants: PrototypeVariantOption<T>[];
  current: T;
  onChange: (next: T) => void;
  /** Optional extra controls (e.g. fixture state / role toggles) surfaced beside the variant label. */
  extra?: React.ReactNode;
}

export function PrototypeSwitcher<T extends string>({
  variants,
  current,
  onChange,
  extra,
}: PrototypeSwitcherProps<T>) {
  const currentIndex = Math.max(
    0,
    variants.findIndex((v) => v.key === current)
  );
  const currentOption = variants[currentIndex] ?? variants[0];

  const cycle = React.useCallback(
    (delta: -1 | 1) => {
      const nextIndex =
        (currentIndex + delta + variants.length) % variants.length;
      onChange(variants[nextIndex].key);
    },
    [currentIndex, variants, onChange]
  );

  React.useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      e.preventDefault();
      cycle(e.key === "ArrowLeft" ? -1 : 1);
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [cycle]);

  if (!import.meta.env.DEV) return null;

  return (
    <div
      role="region"
      aria-label="Prototype variant switcher"
      className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full border border-zinc-700/80 bg-zinc-950/95 px-2.5 py-1.5 text-xs text-zinc-100 shadow-2xl backdrop-blur-md dark:border-zinc-300/30 dark:bg-zinc-900/95"
    >
      <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-300">
        Prototype
      </span>

      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => cycle(-1)}
          aria-label="Previous variant"
          title="Previous variant (←)"
          className="inline-flex size-6 items-center justify-center rounded-full text-zinc-300 transition-colors hover:bg-zinc-800 hover:text-white"
        >
          <ChevronLeft className="size-3.5" />
        </button>

        <span className="min-w-[190px] px-1 text-center font-medium tabular-nums text-white">
          {currentOption.key}
          {currentOption.name ? ` (${currentOption.name})` : ""}
        </span>

        <button
          type="button"
          onClick={() => cycle(1)}
          aria-label="Next variant"
          title="Next variant (→)"
          className="inline-flex size-6 items-center justify-center rounded-full text-zinc-300 transition-colors hover:bg-zinc-800 hover:text-white"
        >
          <ChevronRight className="size-3.5" />
        </button>
      </div>

      {extra && (
        <>
          <div className="h-4 w-px bg-zinc-700/80" />
          <div className="flex items-center gap-1.5">{extra}</div>
        </>
      )}
    </div>
  );
}
