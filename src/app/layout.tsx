import type { Metadata, Viewport } from "next";
import "./globals.css";
import { APP_DESCRIPTION, APP_NAME, APP_TAGLINE } from "@/lib/constants";

export const metadata: Metadata = {
  title: `${APP_NAME} — ${APP_TAGLINE}`,
  description: APP_DESCRIPTION,
  applicationName: APP_NAME,
  authors: [{ name: "LOCKD.IN Team" }],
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
      className="dark antialiased"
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
