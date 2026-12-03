import type { Metadata, Viewport } from "next";
import "./globals.css";
import { APP_NAME } from "@/lib/constants";
import { HOMEPAGE_DESCRIPTION, SITE_KEYWORDS, SITE_URL } from "@/lib/seo";
import { CursorGlow } from "@/components/ui/CursorGlow";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: APP_NAME,
  description: HOMEPAGE_DESCRIPTION,
  applicationName: APP_NAME,
  authors: [{ name: "LOCKD.IN" }],
  keywords: SITE_KEYWORDS,
  icons: {
    icon: "/favicon.ico",
    apple: "/apple-icon.png",
  },
  robots: { index: true, follow: true },
  openGraph: {
    type: "website",
    url: SITE_URL,
    siteName: APP_NAME,
    title: APP_NAME,
    description: HOMEPAGE_DESCRIPTION,
    locale: "en_IN",
    images: [
      {
        url: "/lockdin-logo.webp",
        width: 512,
        height: 512,
        alt: "LOCKD.IN",
      },
    ],
  },
  twitter: {
    card: "summary",
    title: APP_NAME,
    description: HOMEPAGE_DESCRIPTION,
    images: ["/lockdin-logo.webp"],
  },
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
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem('lockdin.theme.v1');if(t==='light'||t==='dark'){document.documentElement.dataset.theme=t;document.documentElement.classList.toggle('dark',t==='dark');}}catch(e){}})();`,
          }}
        />
        <CursorGlow />
        {children}
      </body>
    </html>
  );
}
