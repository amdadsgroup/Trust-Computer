import React from 'react';
import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import prisma from '@/lib/db';
import { getCatalogProductBySlug, getCatalogRelatedProducts } from '@/lib/db/catalog';
import ProductCard from '@/components/products/ProductCard';
import ProductImageGallery from '@/components/products/ProductImageGallery';
import ProductDetailActions from './ProductDetailActions';
import ReviewsSection from '@/components/products/ReviewsSection';
import JsonLd from '@/components/seo/JsonLd';
import {
  buildNaturalProductMetaDescription,
  getBreadcrumbSchema,
  getProductSchema,
} from '@/lib/seo';
import { getCachedProductReviewStats, getCachedInitialProductReviews } from '@/lib/reviews';
import {
  ShieldCheck,
  Truck,
  CheckCircle2,
  ChevronRight,
  Home,
  Star,
} from 'lucide-react';
import { getProductInquiryWhatsAppLink } from '@/lib/whatsapp';
import { edgeCache } from '@/lib/cache-edge';

export const revalidate = 1800;

interface ProductDetailPageProps {
  params: {
    slug: string;
  };
}

const getProductBySlug = edgeCache(
  async (slug: string) => {
    return await getCatalogProductBySlug(slug);
  },
  ['product-detail-data'],
  { revalidate: 1800, tags: ['products'] }
);

const getRelatedProducts = edgeCache(
  async (categoryId: string, productId: string) => {
    return await getCatalogRelatedProducts(categoryId, productId, 4);
  },
  ['related-products-data'],
  { revalidate: 1800, tags: ['products'] }
);

export async function generateStaticParams() {
  try {
    const products = await prisma.product.findMany({
      where: { isActive: true },
      select: { slug: true },
      take: 100,
    });
    return products.map((p) => ({ slug: p.slug }));
  } catch {
    return [];
  }
}

export async function generateMetadata({ params }: ProductDetailPageProps): Promise<Metadata> {
  try {
    const product = await getProductBySlug(params.slug);

    if (!product || !product.isActive) {
      return { title: 'Product Not Found' };
    }

    const description = buildNaturalProductMetaDescription(product);
    const primaryImage =
      product.images?.find((img) => img.isPrimary)?.url || product.images?.[0]?.url;
    const canonicalPath = `/products/${product.slug}`;

    return {
      title: product.name,
      description,
      alternates: {
        canonical: canonicalPath,
      },
      openGraph: {
        title: `${product.name} | Trust Computer`,
        description,
        url: canonicalPath,
        type: 'website',
        images: primaryImage ? [{ url: primaryImage, alt: product.name }] : [],
      },
    };
  } catch {
    return { title: 'Product Details' };
  }
}

export default async function ProductDetailPage({ params }: ProductDetailPageProps) {
  let product: any = null;
  let relatedProducts: any[] = [];
  let initialReviews: any[] = [];
  let reviewStats: any = {
    averageRating: 0,
    totalReviews: 0,
    recommendedPercentage: 0,
    breakdown: {
      5: { count: 0, percentage: 0 },
      4: { count: 0, percentage: 0 },
      3: { count: 0, percentage: 0 },
      2: { count: 0, percentage: 0 },
      1: { count: 0, percentage: 0 },
    },
  };

  try {
    product = await getProductBySlug(params.slug);

    if (product && product.isActive) {
      if (product.categoryId) {
        relatedProducts = await getRelatedProducts(product.categoryId, product.id);
      }

      const [cachedStats, cachedReviews] = await Promise.all([
        getCachedProductReviewStats(product.id),
        getCachedInitialProductReviews(product.id),
      ]);
      reviewStats = cachedStats;
      initialReviews = cachedReviews.reviews || [];
    }
  } catch (e) {
    console.error('Error fetching product detail:', e);
  }

  if (!product || !product.isActive) {
    notFound();
  }

  const productImages = Array.isArray(product.images) ? product.images : [];
  const primaryImageUrl =
    productImages.find((img: any) => img.isPrimary)?.url || productImages[0]?.url;
  const productSpecifications = Array.isArray(product.specifications) ? product.specifications : [];

  const price = Number(product.sellingPrice);
  const comparePrice = product.compareAtPrice ? Number(product.compareAtPrice) : null;
  const hasDiscount = Boolean(comparePrice && comparePrice > price);
  const discountPercent =
    hasDiscount && comparePrice
      ? Math.round(((comparePrice - price) / comparePrice) * 100)
      : 0;

  const whatsappInquiryUrl = getProductInquiryWhatsAppLink({
    name: product.name,
    sku: product.sku,
    price,
    slug: product.slug,
  });

  const breadcrumbItems = [
    { name: 'Home', url: '/' },
    { name: 'Products', url: '/products' },
    ...(product.category
      ? [{ name: product.category.name, url: `/categories/${product.category.slug}` }]
      : []),
    { name: product.name, url: `/products/${product.slug}` },
  ];

  const productJsonLd = getProductSchema(product, reviewStats);
  const breadcrumbJsonLd = getBreadcrumbSchema(breadcrumbItems);
  const hasApprovedReviews = reviewStats.totalReviews > 0;

  return (
    <div className="container mx-auto px-4 py-6 sm:py-8 space-y-10 sm:space-y-12 pb-28 md:pb-12">
      <JsonLd data={[productJsonLd, breadcrumbJsonLd]} />

      {/* Breadcrumb Navigation */}
      <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-slate-500 overflow-x-auto whitespace-nowrap">
        <Link href="/" className="hover:text-brand flex items-center gap-1 shrink-0">
          <Home className="w-3.5 h-3.5" />
          <span>Home</span>
        </Link>
        <ChevronRight className="w-3.5 h-3.5 shrink-0" />
        <Link href="/products" className="hover:text-brand shrink-0">
          Products
        </Link>
        {product.category && (
          <>
            <ChevronRight className="w-3.5 h-3.5 shrink-0" />
            <Link href={`/categories/${product.category.slug}`} className="hover:text-brand shrink-0">
              {product.category.name}
            </Link>
          </>
        )}
        <ChevronRight className="w-3.5 h-3.5 shrink-0" />
        <span className="font-semibold text-slate-900 truncate max-w-xs">{product.name}</span>
      </nav>

      {/* Main Product Showcase Section */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-10 bg-white p-5 sm:p-10 rounded-3xl border border-slate-200 shadow-sm">
        {/* Responsive Multi-Image Gallery Column */}
        <ProductImageGallery
          images={productImages}
          productName={product.name}
          discountPercent={discountPercent}
        />

        {/* Product Details & Actions Column */}
        <div className="flex flex-col justify-between space-y-6">
          <div className="space-y-3">
            {/* Category & Brand Header */}
            <div className="flex items-center gap-2 text-xs">
              {product.category && (
                <Link
                  href={`/categories/${product.category.slug}`}
                  className="text-brand font-semibold hover:underline"
                >
                  {product.category.name}
                </Link>
              )}
              {product.brand && (
                <>
                  <span className="text-slate-300">•</span>
                  <span className="text-slate-600 font-medium">Brand: {product.brand.name}</span>
                </>
              )}
            </div>

            {/* Product Title */}
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 leading-snug">
              {product.name}
            </h1>

            {/* Honest Reviews Rating Quick Link */}
            <a
              href="#customer-reviews"
              className="inline-flex items-center gap-2 text-xs group cursor-pointer w-fit py-0.5"
            >
              <div className="flex items-center gap-0.5">
                {[1, 2, 3, 4, 5].map((star) => (
                  <Star
                    key={star}
                    className={`w-3.5 h-3.5 ${
                      hasApprovedReviews && star <= Math.round(reviewStats.averageRating)
                        ? 'text-amber-400 fill-amber-400'
                        : 'text-slate-300'
                    }`}
                  />
                ))}
              </div>
              {hasApprovedReviews ? (
                <>
                  <span className="font-bold text-slate-800 group-hover:text-brand-600 transition">
                    {reviewStats.averageRating.toFixed(1)}
                  </span>
                  <span className="text-slate-300">•</span>
                  <span className="text-slate-500 group-hover:text-brand-600 group-hover:underline transition">
                    ({reviewStats.totalReviews} customer review{reviewStats.totalReviews === 1 ? '' : 's'})
                  </span>
                </>
              ) : (
                <span className="text-slate-500 group-hover:text-brand-600 group-hover:underline transition">
                  No reviews yet &bull; Write a review
                </span>
              )}
            </a>

            {/* SKU, Optional Barcode & Stock Availability */}
            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              <span className="bg-slate-100 text-slate-700 px-2.5 py-1 rounded-md font-mono">
                SKU: {product.sku}
              </span>

              {product.barcode && (
                <span className="bg-slate-100 text-slate-700 px-2.5 py-1 rounded-md font-mono">
                  Barcode: {product.barcode}
                </span>
              )}

              {product.stock > 0 ? (
                <span className="flex items-center gap-1.5 text-emerald-700 font-semibold bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>In Stock ({product.stock} available)</span>
                </span>
              ) : (
                <span className="text-accent-600 font-bold bg-accent-50 px-2.5 py-1 rounded-md border border-accent-200">
                  Out of Stock
                </span>
              )}

              {product.warrantyInfo && (
                <span className="flex items-center gap-1.5 text-slate-700 font-medium bg-slate-100 px-2.5 py-1 rounded-md">
                  <ShieldCheck className="w-3.5 h-3.5 text-brand" />
                  <span>{product.warrantyInfo}</span>
                </span>
              )}
            </div>

            {/* Pricing Section */}
            <div className="pt-2 flex items-baseline gap-3">
              <span className="text-3xl sm:text-4xl font-black text-slate-900">
                ৳{price.toLocaleString('en-BD')}
              </span>
              {hasDiscount && comparePrice && (
                <span className="text-lg text-slate-400 line-through">
                  ৳{comparePrice.toLocaleString('en-BD')}
                </span>
              )}
            </div>
          </div>

          {/* Interactive Client Add to Cart Component */}
          <ProductDetailActions
            product={{
              id: product.id,
              name: product.name,
              slug: product.slug,
              sku: product.sku,
              price,
              compareAtPrice: comparePrice,
              image: primaryImageUrl,
              stock: product.stock,
              category: product.category,
              brand: product.brand,
              warranty: product.warrantyInfo,
            }}
            whatsappUrl={whatsappInquiryUrl}
          />

          {/* Delivery & Authenticity Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-4 border-t border-slate-100 text-xs text-slate-600">
            <div className="flex items-center gap-2">
              <Truck className="w-4 h-4 text-brand flex-shrink-0" />
              <span>Showroom Pickup &amp; Nationwide Courier Delivery</span>
            </div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600 flex-shrink-0" />
              <span>Genuine Product with Official Warranty Support</span>
            </div>
          </div>
        </div>
      </div>

      {/* Description & Technical Specifications */}
      <div className="bg-white rounded-3xl p-6 sm:p-10 border border-slate-200 shadow-sm space-y-8">
        <div>
          <h2 className="text-xl font-bold text-slate-900 border-b border-slate-200 pb-3 mb-4">
            Product Description
          </h2>
          <div className="text-slate-700 text-sm leading-relaxed whitespace-pre-line">
            {product.description}
          </div>
        </div>

        {/* Specifications Table */}
        {productSpecifications.length > 0 && (
          <div>
            <h2 className="text-xl font-bold text-slate-900 border-b border-slate-200 pb-3 mb-4">
              Technical Specifications
            </h2>
            <div className="border border-slate-200 rounded-2xl overflow-hidden">
              <table className="w-full text-left text-xs sm:text-sm">
                <tbody>
                  {productSpecifications.map((spec: any, idx: number) => (
                    <tr
                      key={spec.id || idx}
                      className={idx % 2 === 0 ? 'bg-slate-50' : 'bg-white'}
                    >
                      <td className="py-3 px-4 font-semibold text-slate-700 w-1/3 border-b border-slate-200/80">
                        {spec.key}
                      </td>
                      <td className="py-3 px-4 text-slate-800 border-b border-slate-200/80">
                        {spec.value}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Customer Reviews Section */}
      <ReviewsSection
        productId={product.id}
        productName={product.name}
        initialStats={reviewStats}
        initialReviews={initialReviews}
      />

      {/* Related Products */}
      {relatedProducts.length > 0 && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900">
              Related Products
            </h2>
            {product.category && (
              <Link
                href={`/categories/${product.category.slug}`}
                className="text-xs font-semibold text-brand hover:underline"
              >
                View All in Category
              </Link>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-6">
            {relatedProducts.map((rel) => (
              <ProductCard
                key={rel.id}
                product={{
                  id: rel.id,
                  name: rel.name,
                  slug: rel.slug,
                  sku: rel.sku,
                  sellingPrice: Number(rel.sellingPrice),
                  compareAtPrice: rel.compareAtPrice ? Number(rel.compareAtPrice) : null,
                  stock: rel.stock,
                  lowStockThreshold: rel.lowStockThreshold,
                  images: Array.isArray(rel.images) ? rel.images : [],
                  category: rel.category,
                  brand: rel.brand,
                  warrantyInfo: rel.warrantyInfo,
                }}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
