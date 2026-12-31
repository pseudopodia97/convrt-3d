import type { Metadata, Viewport } from "next";
import { Gilda_Display, Hanken_Grotesk } from "next/font/google";
import "./globals.css";

const display = Gilda_Display({ variable: "--font-gilda", weight: "400", subsets: ["latin"] });
const sans = Hanken_Grotesk({ variable: "--font-hanken", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "convrt-3d", template: "%s | convrt-3d" },
  description: "Explore homes in 3D before they are built, from the tower down to each room.",
};

export const viewport: Viewport = { themeColor: "#0e0d0c", colorScheme: "dark" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${display.variable} ${sans.variable} h-full antialiased`}>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
