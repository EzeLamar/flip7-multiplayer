import "./globals.css";
import type { Metadata } from "next";
import { Inter, Bricolage_Grotesque } from "next/font/google";
import { PWAInstallPrompt } from "@/components/PWAInstallPrompt";
import { LanguageProvider } from "@/components/language-provider";
import { Toaster } from "@/components/ui/sonner";

const inter = Inter({ subsets: ["latin"] });
const display = Bricolage_Grotesque({
  subsets: ["latin"],
  variable: "--font-display",
  adjustFontFallback: false,
  display: "swap",
});

export const metadata: Metadata = {
  title: "Flip7 Online",
  description: "Card Boardgame multiplayer",
  authors: [{ name: "Ezequiel Lamarque" }],
  icons: {
    icon: [
      { url: "/icons/flip7-icon.svg", type: "image/svg+xml" },
      { url: "/icons/flip7-favicon-32.png", sizes: "32x32", type: "image/png" },
    ],
    apple: [{ url: "/icons/flip7-apple-touch.png", sizes: "180x180" }],
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark">
      <head>
        <link rel="manifest" href="/manifest.json" />
        <meta name="theme-color" content="#0a0c18" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="apple-mobile-web-app-title" content="Flip7" />
                <meta name="mobile-web-app-capable" content="yes" />
      </head>
      <body className={`${inter.className} ${display.variable}`}>
        <LanguageProvider>
          {children}
          <PWAInstallPrompt />
          <Toaster theme="dark" position="top-center" />
        </LanguageProvider>
      </body>
    </html>
  );
}
