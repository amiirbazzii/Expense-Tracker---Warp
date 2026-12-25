import type { Metadata } from "next";
import localFont from "next/font/local";
import "./critical.css";
import "./globals.css";
import { ConvexProvider } from "@/providers/ConvexProvider";
import { OfflineFirstWrapper } from "@/providers/OfflineFirstWrapper";
import { AuthProvider } from "@/contexts/AuthContext";
import { SettingsProvider } from "@/contexts/SettingsContext";
import { ThemeProvider, THEME_INIT_SCRIPT } from "@/contexts/ThemeContext";

import {
  LazyToaster,
} from "@/components/LazyComponents";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { LanguageWrapper } from "@/components/LanguageWrapper";
import { InstallPrompt } from "@/components/InstallPrompt";
import { PwaRegistration } from "@/components/PwaRegistration";

// The Android host hands a private MessagePort to the main document at
// page load. Keep it across client-side navigation and late hydration.
const android = process.env.SPENDLY_ANDROID === "1";
const androidPortScript = `
  window.addEventListener("spendly:theme", function () {
    if (!window.spendlySmsPort) return;
    var color = getComputedStyle(document.documentElement).getPropertyValue("--surface-raised").trim();
    window.spendlySmsPort.postMessage(JSON.stringify({ action: "bars", color: color }));
  });
  window.addEventListener("message", function receive(event) {
    if (event.data !== "spendly:sms" || !event.ports[0] || event.source) return;
    window.removeEventListener("message", receive);
    window.spendlySmsPort = event.ports[0];
    window.dispatchEvent(new Event("spendly:sms-ready"));
    window.dispatchEvent(new Event("spendly:theme"));
  });
`;

const geistMono = localFont({
  src: "./fonts/GeistMonoVF.woff",
  variable: "--font-geist-mono",
  weight: "100 900",
  display: "swap",
  preload: false,
});

const iranSansX = localFont({
  src: [
    {
      path: "./fonts/IRANSansXV.woff2",
      style: "normal",
    },
    {
      path: "./fonts/IRANSansXV.woff",
      style: "normal",
    },
  ],
  variable: "--font-iran-sans",
  weight: "100 900",
  display: "swap",
  preload: true,
});

const poppins = localFont({
  src: [
    {
      path: "./fonts/Poppins-Light.ttf",
      weight: "300",
      style: "normal",
    },
    {
      path: "./fonts/Poppins-Regular.ttf",
      weight: "400",
      style: "normal",
    },
    {
      path: "./fonts/Poppins-Medium.ttf",
      weight: "500",
      style: "normal",
    },
    {
      path: "./fonts/Poppins-SemiBold.ttf",
      weight: "600",
      style: "normal",
    },
    {
      path: "./fonts/Poppins-Bold.ttf",
      weight: "700",
      style: "normal",
    },
    {
      path: "./fonts/Poppins-ExtraBold.ttf",
      weight: "800",
      style: "normal",
    },
  ],
  variable: "--font-poppins",
  display: "swap",
  preload: true,
});

export const metadata: Metadata = {
  title: "Spendly - Expense Tracker",
  description: "Track your daily expenses with ease - Works offline!",
  manifest: "/manifest.json",
  applicationName: "Spendly",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Spendly",
  },
  formatDetection: {
    telephone: false,
  },
  icons: {
    icon: [
      { url: "/favicon-16x16.png", sizes: "16x16", type: "image/png" },
      { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
    ],
    apple: [
      { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  userScalable: true,
  themeColor: "#000000",
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" data-scroll-behavior="smooth" suppressHydrationWarning>
      <head>
        {android && <script dangerouslySetInnerHTML={{ __html: androidPortScript }} />}
        <script
          dangerouslySetInnerHTML={{
            __html: THEME_INIT_SCRIPT,
          }}
        />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link rel="dns-prefetch" href="https://fonts.googleapis.com" />
        <link
          rel="icon"
          type="image/png"
          sizes="16x16"
          href="/favicon-16x16.png"
        />
        <link
          rel="icon"
          type="image/png"
          sizes="32x32"
          href="/favicon-32x32.png"
        />
        <link
          rel="apple-touch-icon"
          sizes="180x180"
          href="/apple-touch-icon.png"
        />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta
          name="apple-mobile-web-app-status-bar-style"
          content="black-translucent"
        />
        <meta name="apple-mobile-web-app-title" content="Expense Tracker" />
      </head>
      <body
        className={`${poppins.variable} ${geistMono.variable} ${iranSansX.variable} font-sans antialiased`}
      >
        <ErrorBoundary>
          <ConvexProvider>
            <AuthProvider>
              <OfflineFirstWrapper>
                <SettingsProvider>
                  <ThemeProvider>
                    <LanguageWrapper>
                      {children}
                      <div id="modal-root"></div>
                      {!android && <InstallPrompt />}
                      {!android && <PwaRegistration />}
                      {/* Keep the fixed header's back and action buttons tappable. */}
                      <LazyToaster
                        position="top-center"
                        offset={{ top: 80 }}
                        mobileOffset={{ top: 80 }}
                      />
                    </LanguageWrapper>
                  </ThemeProvider>
                </SettingsProvider>
              </OfflineFirstWrapper>
            </AuthProvider>
          </ConvexProvider>
        </ErrorBoundary>
      </body>
    </html>
  );
}
