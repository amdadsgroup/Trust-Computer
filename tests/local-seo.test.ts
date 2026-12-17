import { describe, it, expect } from 'vitest';
import { business } from '@/lib/business';
import {
  getLocalBusinessSchema,
  getOrganizationSchema,
  getWebSiteSchema,
  getBreadcrumbSchema,
  getFAQSchema,
  getProductSchema,
  buildNaturalProductMetaDescription,
} from '@/lib/seo';
import fs from 'fs';
import path from 'path';

describe('Trust Computer - Balanced SEO & Structured Data Module', () => {
  describe('1. NAP & Business Identity Consistency', () => {
    it('should have exact official business name and address in Kusumbagh Moulvibazar', () => {
      expect(business.officialFullName).toBe('Trust Computer-Moulvibazar');
      expect(business.address).toContain('T.S Plaza (2nd Floor), Kusumbagh, Moulvibazar');
      expect(business.city).toBe('Moulvibazar');
      expect(business.postalCode).toBe('3200');
      expect(business.country).toBe('Bangladesh');
    });

    it('should have official sales, service, and email contacts', () => {
      expect(business.sales.phone).toBe('01797854836');
      expect(business.service.phone).toBe('01608346407');
      expect(business.email).toBe('trustcomputermb@gmail.com');
      expect(business.productionUrl).toBe('https://trustcomputermb.com');
    });

    it('should have valid real geographic coordinates for Kusumbagh, Moulvibazar', () => {
      expect(business.geo.latitude).toBeCloseTo(24.4829, 2);
      expect(business.geo.longitude).toBeCloseTo(91.7649, 2);
      expect(business.googleMapsUrl).toContain('maps/search');
      expect(business.googleMapsEmbedUrl).toContain('output=embed');
    });
  });

  describe('2. Schema.org Organization, LocalBusiness & Product Structured Data', () => {
    it('should generate concise, accurate LocalBusiness / ComputerStore schema without bloated nested departments', () => {
      const schema: any = getLocalBusinessSchema();
      expect(schema['@context']).toBe('https://schema.org');
      expect(schema['@type']).toBe('ComputerStore');
      expect(schema['@id']).toBe('https://trustcomputermb.com/#store');
      expect(schema.name).toBe('Trust Computer-Moulvibazar');
      expect(schema.telephone).toBe(business.sales.phoneIntl);
      expect(schema.email).toBe('trustcomputermb@gmail.com');
      expect(schema.address['@type']).toBe('PostalAddress');
      expect(schema.address.streetAddress).toBe('T.S Plaza (2nd Floor), Kusumbagh');
      expect(schema.address.addressLocality).toBe('Moulvibazar');
      expect(schema.address.postalCode).toBe('3200');
      expect(schema.address.addressCountry).toBe('BD');
      expect(schema.geo['@type']).toBe('GeoCoordinates');
      expect(schema.geo.latitude).toBe(24.4829);
      expect(schema.geo.longitude).toBe(91.7649);
      expect(schema.openingHoursSpecification[0].opens).toBe('10:00');
      expect(schema.openingHoursSpecification[0].closes).toBe('21:00');
      expect(schema.department).toBeUndefined();
    });

    it('should NOT contain personal names or fake branches in LocalBusiness schema', () => {
      const schemaString = JSON.stringify(getLocalBusinessSchema());
      expect(schemaString).not.toContain('Shiblu');
      expect(schemaString).not.toContain('Ahmed');
      expect(schemaString).not.toContain('Branch 2');
      expect(schemaString).not.toContain('Dhaka Branch');
    });

    it('should generate valid Organization, WebSite, Breadcrumb, and FAQ schemas', () => {
      const org = getOrganizationSchema();
      expect(org['@type']).toBe('Organization');
      expect(org.contactPoint.length).toBeGreaterThanOrEqual(2);

      const website = getWebSiteSchema();
      expect(website['@type']).toBe('WebSite');
      expect(website.potentialAction['@type']).toBe('SearchAction');

      const bc = getBreadcrumbSchema([
        { name: 'Home', url: '/' },
        { name: 'Products', url: '/products' },
      ]);
      expect(bc['@type']).toBe('BreadcrumbList');
      expect(bc.itemListElement).toHaveLength(2);

      const faq = getFAQSchema([
        { question: 'Where is Trust Computer?', answer: 'T.S Plaza, Kusumbagh, Moulvibazar' },
      ]);
      expect(faq['@type']).toBe('FAQPage');
      expect(faq.mainEntity.length).toBe(1);
    });

    it('should generate accurate Product schema with primary image first, optional GTIN, and zero fake ratings', () => {
      const schemaNoReviews = getProductSchema(
        {
          name: 'Samsung 980 500GB PCIe 3.0 NVMe M.2 SSD',
          slug: 'samsung-980-500gb-nvme-ssd',
          sku: 'MZ-V8V500BW',
          barcode: '8806090545931',
          description: 'Fast NVMe M.2 internal SSD for desktops and laptops.',
          sellingPrice: 5800,
          stock: 12,
          brand: { name: 'Samsung' },
          category: { name: 'Laptop & Computer' },
          images: [
            { url: 'https://example.com/secondary.webp', isPrimary: false, sortOrder: 0 },
            { url: 'https://example.com/primary.webp', isPrimary: true, sortOrder: 1 },
          ],
        },
        { averageRating: 0, totalReviews: 0 }
      );

      expect(schemaNoReviews['@type']).toBe('Product');
      expect(schemaNoReviews.sku).toBe('MZ-V8V500BW');
      expect(schemaNoReviews.gtin).toBe('8806090545931');
      expect(schemaNoReviews.brand).toEqual({ '@type': 'Brand', name: 'Samsung' });
      expect(schemaNoReviews.image[0]).toBe('https://example.com/primary.webp');
      expect(schemaNoReviews.offers.availability).toBe('https://schema.org/InStock');
      // Must NOT emit fake aggregateRating when there are 0 reviews
      expect(schemaNoReviews.aggregateRating).toBeUndefined();

      const schemaWithRealReviews = getProductSchema(
        {
          name: 'TP-Link Archer C6 Router',
          slug: 'tp-link-archer-c6',
          sku: 'ARCHER-C6',
          barcode: null,
          description: 'Dual-band AC1200 Gigabit Wi-Fi router.',
          sellingPrice: 3650,
          stock: 0,
        },
        { averageRating: 4.8, totalReviews: 5 }
      );
      expect(schemaWithRealReviews.gtin).toBeUndefined();
      expect(schemaWithRealReviews.mpn).toBeUndefined();
      expect(schemaWithRealReviews.offers.availability).toBe('https://schema.org/OutOfStock');
      expect(schemaWithRealReviews.aggregateRating).toEqual({
        '@type': 'AggregateRating',
        ratingValue: '4.8',
        reviewCount: 5,
        bestRating: '5',
        worstRating: '1',
      });
    });
  });

  describe('3. Natural Product & Category Metadata (No Forced Location Stuffing or Duplicate Titles)', () => {
    it('builds natural product meta descriptions without forcing "Moulvibazar" boilerplate', () => {
      const desc = buildNaturalProductMetaDescription({
        name: 'Asus VP228HE 21.5" Full HD Monitor',
        description:
          'Crisp 21.5-inch Full HD 1080p LED monitor with 1ms response time, HDMI and VGA connectivity, and Asus Eye Care technology.',
        sellingPrice: 12500,
        brand: { name: 'Asus' },
      });

      expect(desc).toContain('21.5-inch Full HD 1080p LED monitor');
      expect(desc.toLowerCase()).not.toContain('moulvibazar');
      expect(desc.length).toBeLessThanOrEqual(165);

      // Even when product description equals product name, fallback description does not force location stuffing
      const shortDesc = buildNaturalProductMetaDescription({
        name: 'A4Tech FG10 Wireless Mouse',
        description: 'A4Tech FG10 Wireless Mouse',
        sellingPrice: 850,
        warrantyInfo: '1 Year Warranty',
      });
      expect(shortDesc).toContain('৳850');
      expect(shortDesc.toLowerCase()).not.toContain('moulvibazar');
    });

    it('verifies product detail page uses natural title, canonical URL, and removes repeated SEO paragraph', () => {
      const productPagePath = path.join(process.cwd(), 'app', '(store)', 'products', '[slug]', 'page.tsx');
      const content = fs.readFileSync(productPagePath, 'utf-8');

      expect(content).toContain('canonical: canonicalPath');
      expect(content).toContain('buildNaturalProductMetaDescription');
      expect(content).not.toContain('Price in Moulvibazar | Trust Computer');
      expect(content).not.toContain('Moulvibazar Showroom Availability');
    });

    it('verifies child pages avoid duplicate "| Trust Computer-Moulvibazar" title suffixes and include canonicals', () => {
      const layoutContent = fs.readFileSync(path.join(process.cwd(), 'app', 'layout.tsx'), 'utf-8');
      expect(layoutContent).toContain("template: '%s | Trust Computer'");

      const pagesToCheck = [
        path.join(process.cwd(), 'app', '(store)', 'products', 'page.tsx'),
        path.join(process.cwd(), 'app', '(store)', 'categories', 'page.tsx'),
        path.join(process.cwd(), 'app', '(store)', 'categories', '[slug]', 'page.tsx'),
        path.join(process.cwd(), 'app', '(store)', 'about', 'page.tsx'),
        path.join(process.cwd(), 'app', '(store)', 'contact', 'page.tsx'),
        path.join(process.cwd(), 'app', '(store)', 'services', 'page.tsx'),
        path.join(process.cwd(), 'app', '(store)', 'moulvibazar', 'page.tsx'),
      ];

      for (const p of pagesToCheck) {
        const content = fs.readFileSync(p, 'utf-8');
        expect(content).toContain('canonical:');
        expect(content).not.toContain('| Trust Computer-Moulvibazar');
      }
    });

    it('does not duplicate global LocalBusiness schema on /moulvibazar or /contact pages', () => {
      const mbContent = fs.readFileSync(
        path.join(process.cwd(), 'app', '(store)', 'moulvibazar', 'page.tsx'),
        'utf-8'
      );
      const contactContent = fs.readFileSync(
        path.join(process.cwd(), 'app', '(store)', 'contact', 'page.tsx'),
        'utf-8'
      );

      expect(mbContent).toContain('Kusumbagh IT & CCTV Showroom');
      expect(mbContent).toContain('getFAQSchema');
      expect(mbContent).toContain('getBreadcrumbSchema');
      expect(mbContent).not.toContain('getLocalBusinessSchema');
      expect(contactContent).not.toContain('getLocalBusinessSchema');
    });
  });

  describe('4. Sitemap, Robots & Showroom Navigation', () => {
    it('includes key public routes in sitemap.ts and allows crawling in robots.ts', () => {
      const sitemapContent = fs.readFileSync(path.join(process.cwd(), 'app', 'sitemap.ts'), 'utf-8');
      expect(sitemapContent).toContain('/products');
      expect(sitemapContent).toContain('/categories');
      expect(sitemapContent).toContain('/moulvibazar');
      expect(sitemapContent).toContain('/services');

      const robotsContent = fs.readFileSync(path.join(process.cwd(), 'app', 'robots.ts'), 'utf-8');
      expect(robotsContent).toContain("allow: '/'");
      expect(robotsContent).toContain("disallow:");
      expect(robotsContent).toContain('/admin/');
      expect(robotsContent).toContain('sitemap.xml');
    });

    it('preserves showroom links in Header and Footer', () => {
      const headerContent = fs.readFileSync(
        path.join(process.cwd(), 'components', 'layout', 'Header.tsx'),
        'utf-8'
      );
      const footerContent = fs.readFileSync(
        path.join(process.cwd(), 'components', 'layout', 'Footer.tsx'),
        'utf-8'
      );

      expect(headerContent).toContain('href="/moulvibazar"');
      expect(footerContent).toContain('href="/moulvibazar"');
    });
  });
});
