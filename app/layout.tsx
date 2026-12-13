import type { Metadata, Viewport } from "next";
import { Archivo, Red_Hat_Mono } from "next/font/google";
import "./tokens.css";
import "./globals.css";
import { Providers } from "@/components/Providers";

const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"], display: "swap", variable: "--font-archivo" });
const redHatMono = Red_Hat_Mono({ subsets: ["latin"], weight: ["400", "500"], display: "swap", variable: "--font-redhat-mono" });

export const metadata: Metadata = {
  title: "Docket: an income statement anyone can check",
  description: "Turn the USDC, USDT and SOL paid to your Solana wallet into a statement in your currency that a landlord or lender can check by scanning one code.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`fonts ${archivo.variable} ${redHatMono.variable}`}>
      <body>
        <a className="skip" href="#content">Skip to content</a>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
