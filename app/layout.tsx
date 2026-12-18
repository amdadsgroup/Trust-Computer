import type { Metadata, Viewport } from 'next';
import dynamic from 'next/dynamic';
import './globals.css';
import Header from '@/components/layout/Header';
import Footer from '@/components/layout/Footer';
import FloatingDock from '@/components/layout/FloatingDock';
import BottomNav from '@/components/layout/BottomNav';
import { CartProvider } from '@/components/cart/CartContext';
import { WishlistProvider } from '@/components/wishlist/WishlistContext';
import { ToastProvider } from '@/components/ui/toast';

const CartDrawer = dynamic(() => import('@/components/cart/CartDrawer'), {
  ssr: false,
});

const NavigationProgress = dynamic(() => import('@/components/ui/NavigationProgress'), {
  ssr: false,
});

export const viewport: Viewport = {
  themeColor: '#2A3B97',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  userScalable: true,
  viewportFit: 'cover',
};

export const metadata: Metadata = {
  title: {
    default: 'Trust Computer — Computers, Laptops & CCTV in Moulvibazar',
    template: '%s | Trust Computer',
  },
  description:
    'Genuine laptops, desktop computers, components, networking equipment, and CCTV security systems at Trust Computer, T.S Plaza (2nd Floor), Kusumbagh, Moulvibazar.',
  keywords: [
    'Trust Computer',
    'Trust Computer Moulvibazar',
    'computers and laptops',
    'CCTV security systems',
    'networking and PC components',
  ],
  authors: [{ name: 'Trust Computer-Moulvibazar' }],
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Trust Computer',
  },
  metadataBase: new URL(process.env.APP_URL || 'https://trustcomputermb.com'),
  icons: {
    icon: [
      { url: '/brand/favicon.png', sizes: '32x32', type: 'image/png' },
      { url: '/brand/favicon-48.png', sizes: '48x48', type: 'image/png' },
    ],
    shortcut: '/brand/favicon.png',
    apple: '/brand/apple-touch-icon.png',
  },
  openGraph: {
    title: 'Trust Computer — Computers, Laptops & CCTV in Moulvibazar',
    description:
      'Genuine computers, laptops, PC components, networking hardware, and CCTV surveillance systems at Trust Computer, Kusumbagh, Moulvibazar.',
    url: 'https://trustcomputermb.com',
    siteName: 'Trust Computer',
    images: [
      {
        url: '/brand/trust-computer-logo.png',
        width: 1024,
        height: 215,
        alt: 'Trust Computer Logo',
      },
    ],
    locale: 'bn_BD',
    type: 'website',
  },
};

import { LanguageProvider } from '@/lib/i18n/LanguageContext';
import { getCachedCategoryCounts } from '@/lib/categories';
import { getLocalBusinessSchema, getOrganizationSchema, getWebSiteSchema } from '@/lib/seo';
import JsonLd from '@/components/seo/JsonLd';

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  let categoryCounts;
  try {
    categoryCounts = await getCachedCategoryCounts();
  } catch (error) {
    console.error('Failed to prefetch category counts in layout:', error);
  }

  const globalSchemas = [
    getLocalBusinessSchema(),
    getOrganizationSchema(),
    getWebSiteSchema(),
  ];

  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;800&display=swap"
        />
        <JsonLd data={globalSchemas} />
      </head>
      <body className="font-sans antialiased min-h-screen flex flex-col bg-slate-50 text-slate-900 touch-manipulation">
        <LanguageProvider>
          <ToastProvider>
            <WishlistProvider>
              <CartProvider>
                <NavigationProgress />
                <Header initialCategoryCounts={categoryCounts} />
                <main className="flex-1 pb-16 md:pb-0">{children}</main>
                <Footer />
                <CartDrawer />
                <FloatingDock />
                <BottomNav />
              </CartProvider>
            </WishlistProvider>
          </ToastProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
