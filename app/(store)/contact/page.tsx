import React from 'react';
import type { Metadata } from 'next';
import ContactPageClient from '@/components/contact/ContactPageClient';
import { getBreadcrumbSchema } from '@/lib/seo';
import JsonLd from '@/components/seo/JsonLd';

export const metadata: Metadata = {
  title: 'Contact & Showroom Location',
  description:
    'Visit Trust Computer at T.S Plaza (2nd Floor), Kusumbagh, Moulvibazar. Sales: 01797854836, Service: 01608346407.',
  alternates: {
    canonical: '/contact',
  },
  openGraph: {
    title: 'Contact & Showroom Location | Trust Computer',
    description:
      'Visit our Kusumbagh showroom or contact our Sales & Service hotlines at T.S Plaza (2nd Floor), Kusumbagh, Moulvibazar.',
    url: '/contact',
  },
};

export default function ContactPage() {
  const breadcrumbs = [
    { name: 'Home', url: '/' },
    { name: 'Contact & Showroom', url: '/contact' },
  ];

  return (
    <>
      <JsonLd data={getBreadcrumbSchema(breadcrumbs)} />
      <ContactPageClient />
    </>
  );
}
