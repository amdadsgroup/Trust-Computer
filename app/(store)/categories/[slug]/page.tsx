import React from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import prisma from '@/lib/db';
import { getCatalogCategoryBySlug } from '@/lib/db/catalog';
import ProductCard from '@/components/products/ProductCard';
import { PackageOpen, ChevronRight, Home, Filter, SlidersHorizontal, Check, ShieldCheck } from 'lucide-react';
import { Prisma } from '@prisma/client';
import { DEFAULT_CATEGORIES } from '@/lib/categories';
import JsonLd from '@/components/seo/JsonLd';
import { getBreadcrumbSchema } from '@/lib/seo';

import { edgeCache } from '@/lib/cache-edge';

export const revalidate = 900;
export const maxDuration = 30;

const getCachedCategoryData = edgeCache(
  async (primarySlug: string, fallbackSlug?: string) => {
    const searchSlugs = [primarySlug.toLowerCase()];
    if (fallbackSlug) {
      searchSlugs.push(fallbackSlug.toLowerCase());
    }

    try {
      const res = await prisma.category.findFirst({
        where: {
          slug: {
            in: searchSlugs,
          },
        },
        select: {
          id: true,
          name: true,
          slug: true,
          description: true,
          products: {
            where: {
              isActive: true,
            },
            select: {
              id: true,
              name: true,
              slug: true,
              sku: true,
              sellingPrice: true,
              compareAtPrice: true,
              stock: true,
              lowStockThreshold: true,
              warrantyInfo: true,
              images: {
                select: { url: true, altText: true, isPrimary: true, sortOrder: true },
                orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }],
                take: 1,
              },
              category: { select: { name: true, slug: true } },
              brand: { select: { name: true, slug: true } },
            },
            orderBy: { createdAt: 'desc' },
            take: 24,
          },
        },
      });
      if (res) return res;
    } catch (err) {
      // Fallback below
    }

    const fallback = (await getCatalogCategoryBySlug(primarySlug)) || (fallbackSlug ? await getCatalogCategoryBySlug(fallbackSlug) : null);
    return fallback;
  },
  ['category-page-data-v3'],
  { revalidate: 900, tags: ['categories', 'products'] }
);

interface CategoryPageProps {
  params: {
    slug: string;
  };
  searchParams: {
    sort?: string;
    brand?: string;
    inStockOnly?: string;
    minPrice?: string;
    maxPrice?: string;
    page?: string;
  };
}

const SLUG_ALIASES: Record<string, { canonical: string; name: string; seoTitle?: string }> = {
  'desktop-components': { canonical: 'computer', name: 'Computer', seoTitle: 'Desktop PCs & Components' },
  'desktop': { canonical: 'computer', name: 'Computer', seoTitle: 'Desktop Computers & Custom Builds' },
  'desktops': { canonical: 'computer', name: 'Computer', seoTitle: 'Desktop Computers & Custom Builds' },
  'computers': { canonical: 'computer', name: 'Computer', seoTitle: 'Desktop Computers & PC Components' },
  'laptops-notebooks': { canonical: 'laptop', name: 'Laptop', seoTitle: 'Laptops & Notebooks' },
  'laptops': { canonical: 'laptop', name: 'Laptop', seoTitle: 'Laptops & Notebooks' },
  'laptop-computer': { canonical: 'laptop', name: 'Laptop', seoTitle: 'Laptops & Notebooks' },
  'cctv-surveillance': { canonical: 'cctv-security', name: 'CCTV & Security', seoTitle: 'CCTV & Surveillance Systems' },
  'cctv-camera': { canonical: 'cctv-security', name: 'CCTV & Security', seoTitle: 'CCTV Cameras & Recorders' },
  'cctv': { canonical: 'cctv-security', name: 'CCTV & Security', seoTitle: 'CCTV & Security Systems' },
  'networking-equipment': { canonical: 'networking', name: 'Networking', seoTitle: 'Routers & Networking Equipment' },
  'routers': { canonical: 'networking', name: 'Networking', seoTitle: 'Wi-Fi Routers & Networking' },
  'router': { canonical: 'networking', name: 'Networking', seoTitle: 'Wi-Fi Routers & Networking' },
  'printers-scanners': { canonical: 'computer-accessories', name: 'Computer Accessories', seoTitle: 'Printers & Computer Accessories' },
  'printers': { canonical: 'computer-accessories', name: 'Computer Accessories', seoTitle: 'Printers & Office Peripherals' },
  'printer': { canonical: 'computer-accessories', name: 'Computer Accessories', seoTitle: 'Printers & Office Peripherals' },
  'monitors': { canonical: 'monitor', name: 'Monitor', seoTitle: 'Monitors & Displays' },
};

const DEFAULT_CATEGORY_SLUGS = [
  'laptop',
  'computer',
  'monitor',
  'gaming',
  'computer-accessories',
  'cctv-security',
  'networking',
  'power-electronics',
  'laptop-computer',
  'desktop-components',
  'laptops-notebooks',
  'laptops',
  'cctv-surveillance',
  'cctv-camera',
  'networking-equipment',
  'printers-scanners',
];

export async function generateStaticParams() {
  try {
    const categories = await prisma.category.findMany({
      select: { slug: true },
    });
    const set = new Set([
      ...categories.map((c) => c.slug.toLowerCase()),
      ...Object.keys(SLUG_ALIASES),
      ...DEFAULT_CATEGORY_SLUGS,
    ]);
    return Array.from(set).map((slug) => ({ slug }));
  } catch {
    return DEFAULT_CATEGORY_SLUGS.map((slug) => ({ slug }));
  }
}

export async function generateMetadata({ params }: CategoryPageProps) {
  const slugLower = params.slug.toLowerCase();
  const alias = SLUG_ALIASES[slugLower];

  const title = alias?.name || params.slug
    .split('-')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');

  let seoTitle = alias?.seoTitle;
  if (!seoTitle) {
    if (slugLower === 'laptop') {
      seoTitle = 'Laptops & Notebooks';
    } else if (slugLower === 'computer') {
      seoTitle = 'Desktop Computers & PC Components';
    } else if (slugLower === 'cctv-security') {
      seoTitle = 'CCTV & Security Systems';
    } else if (slugLower === 'computer-accessories') {
      seoTitle = 'Computer Accessories & Peripherals';
    } else if (slugLower === 'monitor') {
      seoTitle = 'Monitors & Displays';
    } else if (slugLower === 'networking') {
      seoTitle = 'Routers & Networking Equipment';
    } else if (slugLower === 'gaming') {
      seoTitle = 'Gaming Hardware & Peripherals';
    } else if (slugLower === 'power-electronics') {
      seoTitle = 'UPS & Power Electronics';
    } else {
      seoTitle = title;
    }
  }

  const canonicalPath = `/categories/${alias?.canonical || params.slug}`;

  return {
    title: seoTitle,
    description: `Browse genuine ${title} with official brand warranty, specifications, and current pricing at Trust Computer.`,
    alternates: {
      canonical: canonicalPath,
    },
    openGraph: {
      title: `${seoTitle} | Trust Computer`,
      description: `Explore authentic ${title} with official warranty at Trust Computer.`,
      url: canonicalPath,
    },
  };
}

export default async function CategoryPage({ params, searchParams }: CategoryPageProps) {
  const sp = searchParams || {};
  let category: any = null;
  let products: any[] = [];
  let totalCount = 0;
  let categoryBrands: any[] = [];

  const aliasInfo = SLUG_ALIASES[params.slug.toLowerCase()];
  const searchSlugs = [params.slug];
  if (aliasInfo) {
    searchSlugs.push(aliasInfo.canonical);
  }

  const hasFilters = sp.brand || sp.inStockOnly || sp.sort || sp.minPrice || sp.maxPrice;

  try {
    if (!hasFilters) {
      category = await getCachedCategoryData(params.slug, aliasInfo?.canonical);
    } else {
      category = await prisma.category.findFirst({
        where: {
          slug: {
            in: searchSlugs.map((s) => s.toLowerCase()),
          },
        },
        select: {
          id: true,
          name: true,
          slug: true,
          description: true,
          products: {
            where: {
              isActive: true,
              ...(sp.brand ? { brand: { slug: sp.brand } } : {}),
              ...(sp.inStockOnly === 'true' ? { stock: { gt: 0 } } : {}),
              ...((sp.minPrice || sp.maxPrice) ? {
                sellingPrice: {
                  ...(sp.minPrice && !isNaN(Number(sp.minPrice)) ? { gte: parseFloat(sp.minPrice) } : {}),
                  ...(sp.maxPrice && !isNaN(Number(sp.maxPrice)) ? { lte: parseFloat(sp.maxPrice) } : {}),
                }
              } : {}),
            },
            select: {
              id: true,
              name: true,
              slug: true,
              sku: true,
              sellingPrice: true,
              compareAtPrice: true,
              stock: true,
              lowStockThreshold: true,
              warrantyInfo: true,
              images: {
                select: { url: true, altText: true, isPrimary: true, sortOrder: true },
                orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }],
                take: 1,
              },
              category: { select: { name: true, slug: true } },
              brand: { select: { name: true, slug: true } },
            },
            orderBy:
              sp.sort === 'price_asc'
                ? { sellingPrice: 'asc' }
                : sp.sort === 'price_desc'
                ? { sellingPrice: 'desc' }
                : sp.sort === 'name_asc'
                ? { name: 'asc' }
                : { createdAt: 'desc' },
            take: 24,
          },
        },
      });
    }

    if (category) {
      products = category.products || [];
      totalCount = products.length;
    }
  } catch (err) {
    console.error('Error fetching category page:', err);
  }


  if (!category) {
    const fallbackName = aliasInfo?.name || params.slug
      .split('-')
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');

    category = {
      id: params.slug,
      name: fallbackName,
      slug: aliasInfo?.canonical || params.slug,
      description: `Shop authentic ${fallbackName} at best prices from Trust Computer in Moulvibazar. T.S Plaza (2nd Floor), Kusumbagh, Moulvibazar.`,
    };
  }

  // URL helper for filters
  const buildFilterUrl = (key: string, value: string | null) => {
    const p = new URLSearchParams();
    if (sp.sort) p.set('sort', sp.sort);
    if (sp.brand) p.set('brand', sp.brand);
    if (sp.inStockOnly) p.set('inStockOnly', sp.inStockOnly);
    if (sp.minPrice) p.set('minPrice', sp.minPrice);
    if (sp.maxPrice) p.set('maxPrice', sp.maxPrice);

    if (value === null) {
      p.delete(key);
    } else {
      p.set(key, value);
    }

    const query = p.toString();
    return `/categories/${params.slug}${query ? `?${query}` : ''}`;
  };

  const categoryBreadcrumbs = getBreadcrumbSchema([
    { name: 'Home', url: '/' },
    { name: 'Products', url: '/products' },
    { name: category.name, url: `/categories/${aliasInfo?.canonical || params.slug}` },
  ]);

  return (
    <div className="container mx-auto px-4 py-6 sm:py-8 space-y-6 sm:space-y-8">
      <JsonLd data={categoryBreadcrumbs} />
      {/* Breadcrumb Navigation */}
      <nav className="flex items-center gap-1.5 text-xs text-slate-500">
        <Link href="/" className="hover:text-brand-600 flex items-center gap-1">
          <Home className="w-3.5 h-3.5" />
          <span>Home</span>
        </Link>
        <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
        <Link href="/products" className="hover:text-brand-600">
          Products
        </Link>
        <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
        <span className="font-semibold text-slate-900">{category.name}</span>
      </nav>

      {/* Category Header Banner */}
      <div className="bg-gradient-to-r from-brand-900 via-brand-800 to-brand-700 text-white rounded-3xl p-6 sm:p-8 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-6 relative overflow-hidden">
        <div className="absolute right-0 top-0 bottom-0 w-1/3 bg-white/5 skew-x-12 pointer-events-none" />
        <div className="space-y-2 max-w-2xl relative z-10">
          <span className="inline-block bg-white/20 backdrop-blur-sm text-white px-2.5 py-0.5 rounded-full font-mono text-[11px] font-semibold uppercase tracking-wider">
            Trust Computer Moulvibazar
          </span>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            {category.name}
          </h1>
          {category.description ? (
            <p className="text-slate-200 text-xs sm:text-sm leading-relaxed max-w-xl">
              {category.description}
            </p>
          ) : (
            <p className="text-slate-200 text-xs sm:text-sm leading-relaxed max-w-xl">
              Explore genuine {category.name} with official manufacturer warranty and verified specifications at Trust Computer.
            </p>
          )}
        </div>
        <div className="bg-white/10 backdrop-blur-md px-5 py-3 rounded-2xl border border-white/20 text-xs font-bold text-white self-start md:self-auto relative z-10 shrink-0">
          Total {totalCount} {totalCount === 1 ? 'product' : 'products'} listed
        </div>
      </div>

      {/* Filter and Sorting Bar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-3 sm:p-4 flex flex-col md:flex-row items-center justify-between gap-3 shadow-sm">
        {/* Quick Filter Pills */}
        <div className="flex items-center gap-2 overflow-x-auto w-full md:w-auto pb-1 md:pb-0 scrollbar-none">
          <Link
            href={`/categories/${params.slug}`}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition ${
              !sp.brand && !sp.inStockOnly
                ? 'bg-brand-600 text-white shadow-sm'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            All Products
          </Link>

          <Link
            href={buildFilterUrl(
              'inStockOnly',
              sp.inStockOnly === 'true' ? null : 'true'
            )}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap flex items-center gap-1.5 transition ${
              sp.inStockOnly === 'true'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {sp.inStockOnly === 'true' && <Check className="w-3.5 h-3.5" />}
            <span>In Stock Only</span>
          </Link>

          {/* Brand Pills */}
          {categoryBrands.map((b) => {
            const isSelected = sp.brand === b.slug;
            return (
              <Link
                key={b.id}
                href={buildFilterUrl('brand', isSelected ? null : b.slug)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition ${
                  isSelected
                    ? 'bg-brand-600 text-white shadow-sm'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {b.name}
              </Link>
            );
          })}
        </div>

        {/* Sort Controls */}
        <div className="flex items-center gap-2 self-end md:self-auto shrink-0 text-xs">
          <SlidersHorizontal className="w-4 h-4 text-slate-400" />
          <span className="text-slate-500 font-medium">Sort:</span>
          <div className="flex items-center gap-1 bg-slate-50 p-1 rounded-xl border border-slate-200">
            <Link
              href={buildFilterUrl('sort', null)}
              className={`px-2.5 py-1 rounded-lg transition ${
                !sp.sort ? 'bg-white font-bold text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Newest
            </Link>
            <Link
              href={buildFilterUrl('sort', 'price_asc')}
              className={`px-2.5 py-1 rounded-lg transition ${
                sp.sort === 'price_asc' ? 'bg-white font-bold text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Price: Low to High
            </Link>
            <Link
              href={buildFilterUrl('sort', 'price_desc')}
              className={`px-2.5 py-1 rounded-lg transition ${
                sp.sort === 'price_desc' ? 'bg-white font-bold text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Price: High to Low
            </Link>
          </div>
        </div>
      </div>

      {/* Category Products Grid */}
      {products.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
          {products.map((product) => (
            <ProductCard
              key={product.id}
              product={{
                id: product.id,
                name: product.name,
                slug: product.slug,
                sku: product.sku,
                sellingPrice: Number(product.sellingPrice),
                compareAtPrice: product.compareAtPrice ? Number(product.compareAtPrice) : null,
                stock: product.stock,
                lowStockThreshold: product.lowStockThreshold,
                images: product.images,
                category: product.category,
                brand: product.brand,
                warrantyInfo: product.warrantyInfo,
              }}
            />
          ))}
        </div>
      ) : (
        <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center space-y-4 max-w-lg mx-auto shadow-sm">
          <PackageOpen className="w-16 h-16 text-slate-300 mx-auto" />
          <h3 className="text-lg font-bold text-slate-800">
            No Products Found
          </h3>
          <p className="text-xs text-slate-500 leading-relaxed">
            No products found matching these filters. Try adjusting your filters or browse the complete category.
          </p>
          <div className="pt-2">
            <Link
              href={`/categories/${params.slug}`}
              className="inline-block bg-brand-600 hover:bg-brand-700 text-white font-semibold text-xs px-5 py-2.5 rounded-xl transition shadow-sm"
            >
              View All {category.name}
            </Link>
          </div>
        </div>
      )}

      {/* Showroom Trust Strip */}
      <div className="bg-slate-100/80 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-600 border border-slate-200/80">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0" />
          <span>
            Trust Computer — T.S Plaza (2nd Floor), Kusumbagh, Moulvibazar. Hotline: 01797854836
          </span>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <Link
            href="/moulvibazar"
            className="text-blue-700 font-bold hover:underline shrink-0"
          >
            Moulvibazar Tech Guide
          </Link>
          <span className="text-slate-300">•</span>
          <Link
            href="/contact"
            className="text-slate-700 font-semibold hover:underline shrink-0"
          >
            Showroom Map & Contact ➔
          </Link>
        </div>
      </div>
    </div>
  );
}
