import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import "./globals.css";
import { TenantProvider } from "@/lib/tenant-context";
import { TenantSwitcher } from "@/components/TenantSwitcher";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Webhook Engine",
  description: "Async webhook automation engine — jobs, rules, and replay.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col bg-surface-page">
        <TenantProvider>
          <header className="border-b border-hairline bg-surface-card">
            <div className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-3">
              <div className="flex items-center gap-6">
                <Link href="/" className="flex items-center gap-2 font-semibold text-ink-primary">
                  <span className="flex h-6 w-6 items-center justify-center rounded-md bg-accent text-xs font-bold text-accent-ink">
                    W
                  </span>
                  Webhook Engine
                </Link>
                <nav className="flex items-center gap-4 text-sm text-ink-secondary">
                  <Link href="/" className="hover:text-accent">
                    Jobs
                  </Link>
                  <Link href="/rules" className="hover:text-accent">
                    Rules
                  </Link>
                  <Link href="/audit" className="hover:text-accent">
                    Audit Log
                  </Link>
                </nav>
              </div>
              <TenantSwitcher />
            </div>
          </header>
          <main className="flex flex-1 flex-col">{children}</main>
        </TenantProvider>
      </body>
    </html>
  );
}
