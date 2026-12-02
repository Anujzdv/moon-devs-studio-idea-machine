import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Idea Machine — The Moon Devs",
  description: "Turn a music or film brief into an editable YouTube release draft. Built for the space between an idea and its audience.",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
