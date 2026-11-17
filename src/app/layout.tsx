import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "tapmi_lockd.in — Your semester. Your study zone. Lock in.",
  description:
    "AI-powered academic companion exclusively designed for first-year BBA students at TAPMI Bengaluru. Notes Vault, Rescue Kits, Live 1v1 Battle Arena, and AI Study Companion.",
  applicationName: "tapmi_lockd.in",
  authors: [{ name: "tapmi_lockd.in Team" }],
  keywords: ["TAPMI", "BBA", "Study Platform", "Quiz Arena", "Accounting", "Exam Revision"],
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: 'cover',
  interactiveWidget: 'resizes-content',
  maximumScale: 5,
  themeColor: "#111218",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`dark ${geistSans.variable} ${geistMono.variable} antialiased`}
    >
      <body
        suppressHydrationWarning
        className="min-h-screen bg-[#111218] text-[#F1F2F4] selection:bg-[#B6F36A] selection:text-black"
      >
        {children}
      </body>
    </html>
  );
}
