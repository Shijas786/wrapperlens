import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "WrapperLens",
  description: "Compare tokenized real-world-asset wrappers using Solana market data, with evidence behind every number.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
