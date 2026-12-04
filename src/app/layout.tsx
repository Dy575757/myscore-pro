import type { Metadata } from "next";
import type { ReactNode } from "react";
import { BRAND } from "@/lib/brand";
import { readEnv } from "@/lib/env";
import "./globals.css";

export const metadata: Metadata = {
  title: `${BRAND.product} — ${BRAND.poweredBy}`,
  description: BRAND.tagline,
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  const demo = readEnv().APP_MODE === "demo";
  return (
    <html lang="en">
      <body className="min-h-dvh antialiased">
        {demo && (
          <div role="status" className="bg-gold text-evergreen-deep text-center text-sm font-semibold py-1.5">
            Demo environment — synthetic data only. No live reports, charges or mail.
          </div>
        )}
        {children}
        <footer className="mx-auto max-w-6xl px-6 py-10 text-xs text-[var(--muted)]">
          {BRAND.product} · {BRAND.poweredBy} · © {BRAND.owner}
        </footer>
      </body>
    </html>
  );
}
