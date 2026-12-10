import type { Metadata, Viewport } from "next";
import "./globals.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export const metadata: Metadata = {
  title: "FCAI – First Class AI | First Class Employment",
  description: "AI Embassy Mock Interview & Recruitment Management Platform by First Class Employment (Private) Limited, Sri Lanka.",
  // Browser-tab icon follows the uploaded branding logo (Settings -> Branding Logo).
  icons: { icon: "/api/branding/logo", apple: "/api/branding/logo" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
