import type { Metadata } from "next";
import { Oswald, Syne, Schibsted_Grotesk, Newsreader, IBM_Plex_Mono } from "next/font/google";
import "katex/dist/katex.min.css";
import "@/styles/tokens.css";
import "./globals.css";
import "@/styles/editorial.css";
import "@/styles/effects.css";
import "@/styles/app.css";
import Header from "@/components/Layout/Header";
import Footer from "@/components/Footer";
import ScrollProgress from "@/components/ui/ScrollProgress";
import { RoleProvider } from "@/context/RoleContext";

const oswald = Oswald({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  display: "swap",
  variable: "--font-display-loaded",
});

const syne = Syne({
  subsets: ["latin"],
  weight: ["700", "800"],
  display: "swap",
  variable: "--font-syne-loaded",
});

const schibstedGrotesk = Schibsted_Grotesk({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-body-loaded",
});

const newsreader = Newsreader({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-editorial-loaded",
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
  variable: "--font-mono-loaded",
});

export const metadata: Metadata = {
  title: "TUTO — Learning gets easier when confusion is visible",
  description:
    "TUTO is a learning platform for college students and faculty. Ask questions, see where the class is confused, and teach to the gaps.",
  icons: {
    icon: "/logo.png",
    apple: "/logo.png",
  },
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
      className={`${oswald.variable} ${syne.variable} ${schibstedGrotesk.variable} ${newsreader.variable} ${ibmPlexMono.variable}`}
    >
      <body
        className="min-h-screen bg-[var(--paper)] text-[var(--ink-2)] antialiased flex flex-col"
        suppressHydrationWarning
      >
        <RoleProvider>
          <ScrollProgress />
          <Header />
          <main className="flex-1">{children}</main>
          <Footer />
        </RoleProvider>
      </body>
    </html>
  );
}
