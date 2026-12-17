import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "Bindaz Chat", description: "AI chatbot for Messenger, Instagram, WhatsApp and your website" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="bn">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link href="https://fonts.googleapis.com/css2?family=Hind+Siliguri:wght@400;500;600&display=swap" rel="stylesheet" />
      </head>
      <body>{children}</body>
    </html>
  );
}
