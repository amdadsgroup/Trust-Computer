import React from 'react';
import AboutPageClient from '@/components/about/AboutPageClient';

export const metadata = {
  title: 'About Us',
  description:
    'Learn about Trust Computer — our Kusumbagh showroom, genuine hardware commitment, warranty support, and CCTV technical team in Moulvibazar.',
  alternates: {
    canonical: '/about',
  },
};

export default function AboutPage() {
  return <AboutPageClient />;
}
