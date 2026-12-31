import type { Metadata } from "next";
import { Silkscreen, Inter } from "next/font/google";
import "./globals.css";

const pixel = Silkscreen({ weight: ["400", "700"], subsets: ["latin"], variable: "--font-pixel" });
const sans = Inter({ subsets: ["latin"], variable: "--font-sans" });

export const metadata: Metadata = {
  title: "SpritePoser",
  description: "Posa maniquíes pixel art y expórtalos como PNG.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className={`${pixel.variable} ${sans.variable}`}>
      <body>{children}</body>
    </html>
  );
}
