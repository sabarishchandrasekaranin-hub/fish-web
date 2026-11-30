import type { Metadata, Viewport } from "next";
import CampusFrame from "@/components/sites/campus-lost-found/CampusFrame";
import "./globals.css";

export const metadata: Metadata = {
  title: "Fish Web | Lost & Found — Lost something? Let's find it.",
  description: "Fish Web (Lost & Found Management System): report lost belongings, explore found items, verify ownership and arrange a supervised campus handover.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#060b1f",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col"><CampusFrame>{children}</CampusFrame></body>
    </html>
  );
}
