import type { Metadata } from "next";
import { Sidebar } from "@/components/Sidebar";
import "./globals.css";

export const metadata: Metadata = {
  title: "ValidAI",
  description: "Validation workflow (Produits, Templates, Tests)",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr" className="h-full antialiased">
      <body className="min-h-full flex bg-white text-zinc-900">
        <Sidebar />
        <main className="flex-1 min-w-0 p-6">{children}</main>
      </body>
    </html>
  );
}
