import type { Metadata, Viewport } from "next";
import "./globals.css";
import { QueryProvider } from "@/lib/queryClient";
import { Toaster } from "@/components/ui/toast";
import { ThemeProvider } from "@/lib/theme";
import { themeInitScript } from "@/lib/themeInitScript";

export const metadata: Metadata = {
  title: "Medical RCPA Survey",
  description: "Field survey SaaS for retailer, doctor, hospital, competitor and product-wise RCPA data",
  manifest: "/manifest.json"
};

export const viewport: Viewport = {
  themeColor: "#18a687",
  width: "device-width",
  initialScale: 1
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Blocking (not deferred) so data-theme is set before first paint -- this, not the
            ThemeProvider effect, is what actually prevents a flash of the wrong theme. */}
        <script dangerouslySetInnerHTML={{ __html: themeInitScript() }} />
      </head>
      <body>
        <ThemeProvider>
          <QueryProvider>{children}</QueryProvider>
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  );
}