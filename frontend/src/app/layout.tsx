import type { Metadata } from "next";
import { Manrope, Outfit, Geist_Mono, Noto_Sans_Myanmar } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";
import { EllipsisTooltip } from "@/components/ui/ellipsis-tooltip";
import { LocaleSync } from "@/components/locale-sync";
import { ThemeProvider } from "next-themes";

const manrope = Manrope({
  variable: "--font-manrope",
  subsets: ["latin"],
});

const outfit = Outfit({
  variable: "--font-outfit",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const notoMyanmar = Noto_Sans_Myanmar({
  variable: "--font-myanmar",
  subsets: ["myanmar"],
  weight: ["400", "500", "700"],
});

export const metadata: Metadata = {
  title: "29 Jewellery ERP",
  description: "Gold & Jewelry ERP System",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      suppressHydrationWarning
      className={`${manrope.variable} ${outfit.variable} ${geistMono.variable} ${notoMyanmar.variable} h-full antialiased`}
    >
      <body suppressHydrationWarning className="min-h-full flex flex-col">
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          <LocaleSync />
          {children}
          <EllipsisTooltip />
          <Toaster richColors position="top-right" />
        </ThemeProvider>
      </body>
    </html>
  );
}
