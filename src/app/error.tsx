"use client";

import { useEffect } from "react";
import { motion } from "framer-motion";
import { RefreshCw } from "@/components/ui/icons";
import { press, reveal } from "@/lib/motion-presets";

/* Route error boundary — catches render/data errors below the root layout and
   offers recovery instead of a white screen. Styled like EmptyState. */
export default function ErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Route error:", error);
  }, [error]);

  return (
    <div className="min-h-dvh bg-page flex flex-col items-center justify-center p-6 text-center">
      {/* framer, not animate-rise: that utility is switched off once the
          intro has played, which is nearly always by the time a page breaks.
          The content rises, not the full-height ground. */}
      <motion.div {...reveal()} className="flex flex-col items-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-pill bg-primary/5 ring-1 ring-inset ring-hairline">
          <RefreshCw className="h-[26px] w-[26px] text-muted" strokeWidth={2} />
        </div>

        <h1 className="mt-4 font-display text-[calc(22px*var(--ws-fs))] font-semibold tracking-[-0.01em] text-primary">
          Something went wrong
        </h1>
        <p className="mt-2 max-w-[38ch] font-sans text-[calc(15px*var(--ws-fs))] leading-relaxed text-muted">
          The page hit an unexpected error. Your data is fine try loading it
          again.
        </p>
        {error.digest && (
          <p className="mt-3 rounded-pill bg-primary/5 px-3 py-1 font-mono text-[calc(13px*var(--ws-fs))] text-muted tabular-nums ring-1 ring-inset ring-hairline">
            Error {error.digest}
          </p>
        )}

        <motion.button
          type="button"
          {...press}
          onClick={reset}
          className="mt-6 h-12 inline-flex items-center gap-2 rounded-pill bg-brand px-6 font-sans text-[calc(15px*var(--ws-fs))] font-medium text-brand-on transition-[background-color,box-shadow] hover:bg-brand-active hover:glow-cta cursor-pointer"
        >
          <RefreshCw className="h-[18px] w-[18px]" strokeWidth={2} />
          Try again
        </motion.button>
      </motion.div>
    </div>
  );
}
