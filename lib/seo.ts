import { business } from './business';

const BASE_URL = (process.env.APP_URL || business.productionUrl).replace(/\/+$/, '');

/**
 * Trust Computer-Moulvibazar
 * Balanced, Accurate Schema.org Structured Data & Metadata Helpers
 *
 * - Real, verified business NAP (Name, Address, Phone)
 * - Real geo-coordinates for Kusumbagh, Moulvibazar
 * - Accurate Product structured data derived strictly from database fields
 * - No fake ratings, no fake reviews, no keyword stuffing
 */

export function getLocalBusinessSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'ComputerStore',
    '@id': `${BASE_URL}/#store`,
    name: business.officialFullName,
    alternateName: business.name,
    url: BASE_URL,
    logo: `${BASE_URL}/brand/trust-computer-logo.png`,
    image: `${BASE_URL}/brand/trust-computer-logo.png`,
    description:
      'Computer, laptop, networking hardware, and CCTV security showroom at T.S Plaza (2nd Floor), Kusumbagh, Moulvibazar.',
    telephone: business.sales.phoneIntl,
    email: business.email,
    priceRange: '৳৳',
    paymentAccepted: ['Cash', 'bKash', 'Bank Transfer'],
    currenciesAccepted: 'BDT',
    address: {
      '@type': 'PostalAddress',
      streetAddress: 'T.S Plaza (2nd Floor), Kusumbagh',
      addressLocality: 'Moulvibazar',
      addressRegion: 'Sylhet Division',
      postalCode: business.postalCode,
      addressCountry: 'BD',
    },
    geo: {
      '@type': 'GeoCoordinates',
      latitude: business.geo.latitude,
      longitude: business.geo.longitude,
    },
    hasMap: business.googleMapsUrl,
    openingHoursSpecification: [
      {
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: [
          'Saturday',
          'Sunday',
          'Monday',
          'Tuesday',
          'Wednesday',
          'Thursday',
        ],
        opens: '10:00',
        closes: '21:00',
      },
    ],
    sameAs: [business.facebookUrl],
  };
}

export function getOrganizationSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': `${BASE_URL}/#organization`,
    name: business.officialFullName,
    alternateName: business.name,
    url: BASE_URL,
    logo: `${BASE_URL}/brand/trust-computer-logo.png`,
    email: business.email,
    sameAs: [business.facebookUrl],
    contactPoint: [
      {
        '@type': 'ContactPoint',
        telephone: business.sales.phoneIntl,
        contactType: 'sales',
        areaServed: 'BD',
        availableLanguage: ['Bengali', 'English'],
      },
      {
        '@type': 'ContactPoint',
        telephone: business.service.phoneIntl,
        contactType: 'technical support',
        areaServed: 'BD',
        availableLanguage: ['Bengali', 'English'],
      },
    ],
  };
}

export function getWebSiteSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': `${BASE_URL}/#website`,
    url: BASE_URL,
    name: business.officialFullName,
    alternateName: business.name,
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${BASE_URL}/products?search={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  };
}

export function getBreadcrumbSchema(items: { name: string; url: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: item.url.startsWith('http') ? item.url : `${BASE_URL}${item.url}`,
    })),
  };
}

export function getFAQSchema(faqs: { question: string; answer: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((faq) => ({
      '@type': 'Question',
      name: faq.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: faq.answer,
      },
    })),
  };
}

/**
 * Strips markdown formatting and repetitive location SEO paragraphs to produce
 * a concise, natural, customer-focused meta description (<= 160 chars).
 */
export function buildNaturalProductMetaDescription(product: {
  name: string;
  description?: string | null;
  sellingPrice?: number | string | null;
  brand?: { name: string } | null;
  warrantyInfo?: string | null;
}): string {
  const rawDesc = (product.description || '')
    .replace(/^#{1,6}\s+.*$/gm, ' ')
    .replace(/^\s*[\*\-•]\s+/gm, ' ')
    .replace(/[*_`~]/g, '')
    .replace(/\r?\n+/g, ' ')
    // Strip repetitive promotional location paragraphs from meta snippet if present
    .replace(
      /Trust Computer,?\s*Moulvibazar offers[^.]*\.(?:\s*Customers searching for[^.]*\.)?/gi,
      ' '
    )
    .replace(/\s+/g, ' ')
    .trim();

  const priceNum = Number(product.sellingPrice || 0);
  const priceText = priceNum > 0 ? `৳${priceNum.toLocaleString('en-BD')}` : '';

  // Use actual product description when it adds meaningful detail beyond just repeating the title
  if (rawDesc.length >= 45 && rawDesc.toLowerCase() !== product.name.trim().toLowerCase()) {
    if (rawDesc.length <= 158) {
      return rawDesc;
    }
    const sliced = rawDesc.slice(0, 155);
    const lastSpace = sliced.lastIndexOf(' ');
    return `${(lastSpace > 100 ? sliced.slice(0, lastSpace) : sliced).replace(/[.,;:\-\s]+$/, '')}.`;
  }

  const parts: string[] = [product.name.trim()];
  if (product.brand?.name && !product.name.toLowerCase().includes(product.brand.name.toLowerCase())) {
    parts[0] = `${product.brand.name} ${parts[0]}`;
  }
  const details: string[] = [];
  if (priceText) details.push(`Price: ${priceText}`);
  if (product.warrantyInfo) details.push(product.warrantyInfo.trim());

  return details.length > 0
    ? `${parts[0]} (${details.join(' • ')}). Specifications, stock availability, and official warranty at Trust Computer.`
    : `${parts[0]}. View specifications, pricing, and availability at Trust Computer.`;
}

export function getProductSchema(
  product: {
    name: string;
    slug: string;
    sku: string;
    barcode?: string | null;
    description?: string | null;
    sellingPrice: number | string;
    stock: number;
    images?: Array<{ url: string; isPrimary?: boolean | null; sortOrder?: number | null }>;
    brand?: { name: string } | null;
    category?: { name: string } | null;
  },
  reviewStats?: { averageRating: number; totalReviews: number } | null
) {
  const productUrl = `${BASE_URL}/products/${product.slug}`;
  const rawImages = Array.isArray(product.images) ? product.images : [];
  const sortedImages = [...rawImages]
    .filter((img) => img && typeof img.url === 'string' && img.url.trim().length > 0)
    .sort(
      (a, b) =>
        (b.isPrimary ? 1 : 0) - (a.isPrimary ? 1 : 0) ||
        (a.sortOrder ?? 0) - (b.sortOrder ?? 0)
    )
    .map((img) => (img.url.startsWith('http') ? img.url : `${BASE_URL}${img.url}`));

  const cleanDesc = (product.description || product.name)
    .replace(/[#*_`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1000);

  const schema: Record<string, any> = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    url: productUrl,
    description: cleanDesc,
    sku: product.sku,
  };

  if (sortedImages.length > 0) {
    schema.image = sortedImages;
  }

  const cleanBarcode = (product.barcode || '').trim();
  if (cleanBarcode) {
    if (/^(?:\d{8}|\d{12,14})$/.test(cleanBarcode)) {
      schema.gtin = cleanBarcode;
    } else {
      schema.mpn = cleanBarcode;
    }
  }

  if (product.brand?.name) {
    schema.brand = {
      '@type': 'Brand',
      name: product.brand.name,
    };
  }

  if (product.category?.name) {
    schema.category = product.category.name;
  }

  schema.offers = {
    '@type': 'Offer',
    url: productUrl,
    priceCurrency: 'BDT',
    price: Number(product.sellingPrice).toString(),
    itemCondition: 'https://schema.org/NewCondition',
    availability:
      product.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
    seller: {
      '@type': 'Organization',
      '@id': `${BASE_URL}/#organization`,
      name: business.officialFullName,
      url: BASE_URL,
    },
  };

  if (reviewStats && reviewStats.totalReviews > 0 && reviewStats.averageRating > 0) {
    schema.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: Number(reviewStats.averageRating).toFixed(1),
      reviewCount: reviewStats.totalReviews,
      bestRating: '5',
      worstRating: '1',
    };
  }

  return schema;
}
