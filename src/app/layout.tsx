import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "YCCE Campus OS | Vigilantes ERP & Udaan AI",
  description:
    "Next-generation Academic ERP with Deterministic Scheduling, Mentor Engine, Early-Warning Risk Detection, DG Vault, and Udaan Sarvam Voice AI.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">{children}</body>
    </html>
  );
}
