import type { Metadata, Viewport } from "next";
import "./globals.css";
import AppShell from "@/components/shell/AppShell";
import ChatShell from "@/components/chat/ChatShell";
import { ThemeProvider } from "@/components/theme/ThemeProvider";
import SentryClientInit from "@/components/SentryClientInit";
import AdSenseScript from "@/components/AdSenseScript";
import { SITE_URL } from "@/lib/seo/site";
import AgentHeadLinks from "@/components/agent/AgentHeadLinks";
import WebMcpTools from "@/components/agent/WebMcpTools";

const siteUrl = SITE_URL;

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f8fafc" },
    { media: "(prefers-color-scheme: dark)", color: "#0B0F14" },
  ],
};

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "SparesX – Mobile Spare Parts Marketplace",
    template: "%s | SparesX",
  },
  description:
    "Marketplace for mobile repair technicians to list, find, and request spare parts. Verified listings, trust scores, and direct connections with technicians.",
  keywords: [
    "mobile spare parts",
    "technician marketplace",
    "phone parts",
    "mobile repair",
    "spare parts technician",
  ],
  authors: [{ name: "SparesX Team" }],
  // Do NOT set alternates.canonical here — Next merges it onto every child
  // page that omits its own, which made /terms, /privacy, etc. point at "/".
  openGraph: {
    title: "SparesX – Mobile Spare Parts Marketplace",
    description:
      "List, find, and request spare parts with verified technicians. Connect directly — SparesX does not process payments.",
    url: siteUrl,
    siteName: "SparesX",
    type: "website",
    locale: "en_IN",
  },
  twitter: {
    card: "summary_large_image",
    title: "SparesX – Mobile Spare Parts Marketplace",
    description:
      "Verified technician listings, trust scores, and direct technician connections for mobile spare parts.",
  },
  appleWebApp: {
    capable: true,
    title: "SparesX",
    statusBarStyle: "default",
  },
  other: {
    "apple-mobile-web-app-capable": "yes",
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
};

const themeBootScript = `(function(){try{var k='sparesx-theme';var t=localStorage.getItem(k);var d=window.matchMedia('(prefers-color-scheme: dark)').matches;var r=(t==='dark'||t==='light')?t:(d?'dark':'light');var e=document.documentElement;e.setAttribute('data-theme',r);e.style.colorScheme=r;}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootScript }} />
        <AgentHeadLinks />
      </head>
      <body className="antialiased min-h-screen flex flex-col font-sans bg-[var(--surface-2)] text-[var(--ink)]">
        <a href="#main-content" className="skip-to-content">
          Skip to content
        </a>
        <AdSenseScript />
        <WebMcpTools />
        <ThemeProvider>
          <SentryClientInit />
          <ChatShell>
            <AppShell>{children}</AppShell>
          </ChatShell>
        </ThemeProvider>
      </body>
    </html>
  );
}
