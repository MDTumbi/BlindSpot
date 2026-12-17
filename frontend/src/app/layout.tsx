import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "BlindSpot — 3-Layer AI Website Auditor",
  description:
    "End-to-end UI, Interactive Flow, and Backend API Security Auditor powered by Playwright & AWS Strands Agents.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-zinc-950 text-zinc-100 antialiased">
        {children}
      </body>
    </html>
  );
}
