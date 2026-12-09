import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "FCAI – First Class AI | First Class Employment",
  description: "AI Embassy Mock Interview & Recruitment Management Platform by First Class Employment (Private) Limited, Sri Lanka.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
