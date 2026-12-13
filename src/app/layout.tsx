import type { Metadata } from "next";
import "@fontsource/sarabun/thai-400.css";
import "@fontsource/sarabun/thai-500.css";
import "@fontsource/sarabun/thai-600.css";
import "@fontsource/sarabun/thai-700.css";
import "@fontsource/sarabun/latin-400.css";
import "@fontsource/sarabun/latin-600.css";
import "@fontsource/sarabun/latin-700.css";
import { Providers } from "@/components/providers";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "DEKLW Queue — เพลงดี ๆ มีไว้แชร์",
    template: "%s | DEKLW Queue",
  },
  description:
    "ระบบคิวเพลง YouTube สำหรับโรงเรียน สแกน QR ขอเพลง และแบ่งปันเพลงโปรดในห้องของคุณ",
  robots: { index: false, follow: false },
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="th" suppressHydrationWarning className="min-h-full antialiased">
      <body className="min-h-screen">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
