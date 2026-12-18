'use server';

import { revalidatePath, revalidateTag } from 'next/cache';
import prisma from '@/lib/db';
import { requireAuth, recordAuditLog, getValidAdminUserId } from '@/lib/auth';
import { productCreateSchema } from '@/lib/validations';
import { InventoryMovementType } from '@prisma/client';
import { ensureCategoryExistsInDb, validateBrandId } from '@/lib/categories';
import { createAdminClient } from '@/lib/supabase/admin';
import { revalidateEdgeTag } from '@/lib/cache-edge';
import {
  findPotentialDuplicateProducts,
  type DuplicateProductMatch,
} from '@/lib/products/duplicate-detection';

export interface ParsedProductImageInput {
  id?: string;
  url: string;
  altText?: string | null;
  isPrimary: boolean;
  sortOrder: number;
}

// Short-TTL idempotency map to prevent duplicate records from rapid repeated form submissions
const recentCreateIdempotencyCache = new Map<string, { productId: string; expiresAt: number }>();

function pruneIdempotencyCache() {
  const now = Date.now();
  recentCreateIdempotencyCache.forEach((val, key) => {
    if (val.expiresAt <= now) {
      recentCreateIdempotencyCache.delete(key);
    }
  });
}

function revalidateProductCaches(slug?: string) {
  revalidateTag('products');
  revalidateTag('homepage');
  revalidateTag('category-counts');
  revalidateEdgeTag('products');
  revalidateEdgeTag('homepage');
  revalidateEdgeTag('category-counts');
  revalidatePath('/admin/products');
  revalidatePath('/admin');
  revalidatePath('/');
  revalidatePath('/products');
  if (slug) {
    revalidatePath(`/products/${slug}`);
  }
}

function parseProductImagesFromFormData(formData: FormData): {
  images: ParsedProductImageInput[];
  hasExplicitImagesJson: boolean;
  imageUrl: string;
} {
  const imageUrl = ((formData.get('imageUrl') as string) || '').trim();
  const rawImagesJson = formData.get('imagesJson');

  if (typeof rawImagesJson === 'string' && rawImagesJson.trim() !== '') {
    try {
      const parsed = JSON.parse(rawImagesJson);
      if (Array.isArray(parsed)) {
        const seenUrls = new Set<string>();
        const cleaned: ParsedProductImageInput[] = [];

        for (const item of parsed) {
          const url = typeof item?.url === 'string' ? item.url.trim() : '';
          if (!url || seenUrls.has(url)) continue;
          seenUrls.add(url);
          cleaned.push({
            id: typeof item?.id === 'string' && item.id.trim() ? item.id.trim() : undefined,
            url,
            altText:
              typeof item?.altText === 'string' && item.altText.trim()
                ? item.altText.trim()
                : null,
            isPrimary: Boolean(item?.isPrimary),
            sortOrder: cleaned.length,
          });
        }

        if (cleaned.length > 0) {
          const primaryIdx = cleaned.findIndex((img) => img.isPrimary);
          const effectivePrimary = primaryIdx >= 0 ? primaryIdx : 0;
          cleaned.forEach((img, idx) => {
            img.isPrimary = idx === effectivePrimary;
            img.sortOrder = idx;
          });
        }

        return {
          images: cleaned,
          hasExplicitImagesJson: true,
          imageUrl: cleaned.find((i) => i.isPrimary)?.url || cleaned[0]?.url || '',
        };
      }
    } catch {
      // Fall back to imageUrl field if imagesJson was malformed
    }
  }

  return {
    images: imageUrl ? [{ url: imageUrl, isPrimary: true, sortOrder: 0 }] : [],
    hasExplicitImagesJson: false,
    imageUrl,
  };
}

function generateAutoSku(): string {
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  let suffix = '';
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(6);
    crypto.getRandomValues(bytes);
    for (let i = 0; i < bytes.length; i++) {
      suffix += alphabet[bytes[i] % alphabet.length];
    }
  } else {
    for (let i = 0; i < 6; i++) {
      suffix += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
  }
  return `TC-${suffix}`;
}

function parseProductFormData(formData: FormData, isUpdate = false) {
  const name = ((formData.get('name') as string) || '').trim();
  const slug = ((formData.get('slug') as string) || '').toLowerCase().trim();
  const rawSku = formData.get('sku');
  const sku = typeof rawSku === 'string' ? rawSku.trim() || null : null;
  const rawBarcode = formData.get('barcode');
  const barcode = typeof rawBarcode === 'string' ? rawBarcode.trim() || null : null;
  const description = ((formData.get('description') as string) || '').trim();
  const sellingPrice = parseFloat(formData.get('sellingPrice') as string);
  const compareAtPrice = formData.get('compareAtPrice')
    ? parseFloat(formData.get('compareAtPrice') as string)
    : null;
  const costPrice = formData.get('costPrice')
    ? parseFloat(formData.get('costPrice') as string)
    : null;
  const rawStock = formData.get('stock') as string;
  const parsedStock =
    rawStock !== null && rawStock !== '' ? parseInt(rawStock, 10) : isUpdate ? NaN : 0;
  const stock = isUpdate ? parsedStock : parsedStock || 0;
  const lowStockThreshold = parseInt(formData.get('lowStockThreshold') as string, 10) || 3;
  const isFeatured = formData.get('isFeatured') === 'on';
  const isNewArrival = formData.get('isNewArrival') === 'on';
  const isBestSeller = formData.get('isBestSeller') === 'on';
  const isActive = formData.get('isActive') === 'on';
  const warrantyInfo = ((formData.get('warrantyInfo') as string) || '').trim() || null;
  const categoryId = ((formData.get('categoryId') as string) || '').trim();
  const brandId = ((formData.get('brandId') as string) || '').trim() || null;

  const { images, hasExplicitImagesJson, imageUrl } = parseProductImagesFromFormData(formData);

  const validation = productCreateSchema.safeParse({
    name,
    slug,
    sku,
    barcode,
    description,
    sellingPrice,
    compareAtPrice,
    costPrice,
    stock: isNaN(stock) ? 0 : Math.max(0, stock),
    lowStockThreshold,
    isFeatured,
    isActive,
    warrantyInfo,
    categoryId,
    brandId,
    images,
    specifications: [],
    variants: [],
  });

  return {
    validation,
    data: {
      name,
      slug,
      sku,
      barcode,
      description,
      sellingPrice,
      compareAtPrice,
      costPrice,
      stock,
      lowStockThreshold,
      isFeatured,
      isNewArrival,
      isBestSeller,
      isActive,
      warrantyInfo,
      categoryId,
      brandId,
      imageUrl,
      images,
      hasExplicitImagesJson,
    },
  };
}

async function checkDuplicateSkuOrSlugSupabase(
  sb: NonNullable<ReturnType<typeof createAdminClient>>,
  sku: string | null,
  slug: string,
  excludeProductId?: string
): Promise<{
  error: string | null;
  skuMatch?: any;
  slugMatch?: any;
}> {
  let slugQuery = sb
    .from('products')
    .select('id, name, sku, slug, barcode, sellingPrice, stock, isActive')
    .eq('slug', slug);

  if (excludeProductId) {
    slugQuery = slugQuery.neq('id', excludeProductId);
  }

  let skuRes: { data: any; error: any } = { data: null, error: null };
  if (sku) {
    let skuQuery = sb
      .from('products')
      .select('id, name, sku, slug, barcode, sellingPrice, stock, isActive')
      .eq('sku', sku);
    if (excludeProductId) {
      skuQuery = skuQuery.neq('id', excludeProductId);
    }
    const [resolvedSku, resolvedSlug] = await Promise.all([
      skuQuery.limit(1).maybeSingle(),
      slugQuery.limit(1).maybeSingle(),
    ]);
    skuRes = resolvedSku;
    if (skuRes.error) throw new Error(skuRes.error.message);
    if (resolvedSlug.error) throw new Error(resolvedSlug.error.message);

    const suffix = excludeProductId ? ' by another product.' : '. Please enter a unique SKU.';
    const slugSuffix = excludeProductId ? ' by another product.' : '. Please enter a unique slug.';

    if (skuRes.data) {
      return {
        error: `This SKU (${sku}) is already in use${suffix}`,
        skuMatch: skuRes.data,
      };
    }
    if (resolvedSlug.data) {
      return {
        error: `This URL slug (${slug}) is already in use${slugSuffix}`,
        slugMatch: resolvedSlug.data,
      };
    }
    return { error: null };
  }

  const slugRes = await slugQuery.limit(1).maybeSingle();
  if (slugRes.error) throw new Error(slugRes.error.message);

  const slugSuffix = excludeProductId ? ' by another product.' : '. Please enter a unique slug.';
  if (slugRes.data) {
    return {
      error: `This URL slug (${slug}) is already in use${slugSuffix}`,
      slugMatch: slugRes.data,
    };
  }
  return { error: null };
}

function buildFallbackDuplicateMatch(
  raw: any,
  reason: string,
  fallbackInput: { name: string; sku: string | null; slug: string },
  flags: { isExactSku: boolean; isExactSlug: boolean }
): DuplicateProductMatch {
  return {
    id: raw.id,
    name: raw.name || fallbackInput.name,
    sku: raw.sku || fallbackInput.sku || '',
    slug: raw.slug || fallbackInput.slug,
    barcode: raw.barcode ?? null,
    sellingPrice: Number(raw.sellingPrice ?? 0),
    stock: Number(raw.stock ?? 0),
    isActive: raw.isActive ?? true,
    brandName: raw.brand?.name || null,
    categoryName: raw.category?.name || null,
    imageUrl: Array.isArray(raw.images) && raw.images[0]?.url ? raw.images[0].url : null,
    matchReasons: [reason],
    isExactSku: flags.isExactSku,
    isExactSlug: flags.isExactSlug,
    score: flags.isExactSku ? 100 : 95,
  };
}

/**
 * Standalone server action for checking potential duplicate products on demand.
 */
export async function checkDuplicateProductAction(
  input: {
    name: string;
    sku?: string | null;
    slug?: string;
    barcode?: string | null;
    brandId?: string | null;
    categoryId?: string | null;
  },
  excludeProductId?: string
) {
  await requireAuth();
  const duplicates = await findPotentialDuplicateProducts(input, { excludeProductId });
  return {
    hasDuplicates: duplicates.length > 0,
    hasExactSkuConflict: duplicates.some((d) => d.isExactSku),
    duplicates,
  };
}

export async function createProductAction(formData: FormData) {
  const session = await requireAuth();

  // 0. Guard against repeated submissions using form idempotency key
  const idempotencyKey = ((formData.get('idempotencyKey') as string) || '').trim();
  if (idempotencyKey.length >= 8) {
    pruneIdempotencyCache();
    const existingSubmission = recentCreateIdempotencyCache.get(idempotencyKey);
    if (existingSubmission) {
      return {
        success: true,
        productId: existingSubmission.productId,
        deduplicated: true,
      };
    }
  }

  const confirmDuplicate = formData.get('confirmDuplicate') === 'true';
  const { validation, data } = parseProductFormData(formData, false);

  if (!validation.success) {
    return {
      error: validation.error.errors.map((e) => `${e.path.join('.')}: ${e.message}`).join(', '),
    };
  }

  const {
    name,
    sku,
    barcode,
    description,
    sellingPrice,
    compareAtPrice,
    costPrice,
    stock,
    lowStockThreshold,
    isFeatured,
    isNewArrival,
    isBestSeller,
    isActive,
    warrantyInfo,
    categoryId,
    brandId,
    images,
  } = data;

  let effectiveSlug = data.slug;
  const userProvidedSku = sku;

  // 1. Server-side potential duplicate check before saving
  const potentialDuplicates = await findPotentialDuplicateProducts({
    name,
    sku: userProvidedSku,
    slug: effectiveSlug,
    barcode,
    brandId,
    categoryId,
  });

  if (potentialDuplicates.length > 0) {
    const exactSkuMatch = userProvidedSku
      ? potentialDuplicates.find((d) => d.isExactSku)
      : undefined;
    if (exactSkuMatch) {
      return {
        error: `This SKU (${userProvidedSku}) is already in use. Please enter a unique SKU.`,
        duplicateWarning: true,
        hasExactSkuConflict: true,
        duplicates: potentialDuplicates,
      };
    }

    if (!confirmDuplicate) {
      return {
        duplicateWarning: true,
        hasExactSkuConflict: false,
        duplicates: potentialDuplicates,
      };
    }
  }

  // Resolve final SKU: keep admin-entered SKU or auto-generate a concise unique store SKU
  const finalSku = userProvidedSku || generateAutoSku();

  try {
    let product: { id: string; name: string; sku: string } | null = null;
    let validUserId: string | null = null;

    try {
      // Check duplicate SKU (only if user entered one) or Slug in Prisma
      const existing = await prisma.product.findFirst({
        where: {
          OR: [
            ...(userProvidedSku ? [{ sku: userProvidedSku }] : []),
            { slug: effectiveSlug },
          ],
        },
        include: {
          brand: { select: { name: true } },
          category: { select: { name: true } },
          images: { orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }], take: 1 },
        },
      });

      if (existing) {
        if (userProvidedSku && existing.sku.toLowerCase() === userProvidedSku.toLowerCase()) {
          return {
            error: `This SKU (${userProvidedSku}) is already in use. Please enter a unique SKU.`,
            duplicateWarning: true,
            hasExactSkuConflict: true,
            duplicates:
              potentialDuplicates.length > 0
                ? potentialDuplicates
                : [
                    buildFallbackDuplicateMatch(
                      existing,
                      'Exact SKU match',
                      { name, sku: userProvidedSku, slug: effectiveSlug },
                      { isExactSku: true, isExactSlug: existing.slug === effectiveSlug }
                    ),
                  ],
          };
        }

        if (existing.slug === effectiveSlug) {
          if (!confirmDuplicate) {
            return {
              error: `This URL slug (${effectiveSlug}) is already in use. Please enter a unique slug.`,
              duplicateWarning: true,
              hasExactSkuConflict: false,
              duplicates:
                potentialDuplicates.length > 0
                  ? potentialDuplicates
                  : [
                      buildFallbackDuplicateMatch(
                        existing,
                        'Identical URL slug',
                        { name, sku: userProvidedSku, slug: effectiveSlug },
                        { isExactSku: false, isExactSlug: true }
                      ),
                    ],
            };
          }
          // Admin confirmed continuing with genuinely different product — auto-disambiguate slug
          const skuSuffix = finalSku
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .slice(0, 16);
          const candidateSlug = `${effectiveSlug}-${skuSuffix || Date.now().toString(36).slice(-4)}`;
          const secondCheck = await prisma.product.findUnique({
            where: { slug: candidateSlug },
            select: { id: true },
          });
          effectiveSlug = secondCheck
            ? `${effectiveSlug}-${Date.now().toString(36).slice(-5)}`
            : candidateSlug;
        }
      }

      const [validatedCategoryId, validatedBrandId, resolvedUserId] = await Promise.all([
        ensureCategoryExistsInDb(categoryId),
        validateBrandId(brandId),
        getValidAdminUserId(session.userId),
      ]);
      validUserId = resolvedUserId;

      product = await prisma.$transaction(async (tx) => {
        const prod = await tx.product.create({
          data: {
            name,
            slug: effectiveSlug,
            sku: finalSku,
            barcode,
            description,
            sellingPrice,
            compareAtPrice,
            costPrice,
            stock,
            lowStockThreshold,
            isFeatured,
            isNewArrival,
            isBestSeller,
            isActive,
            warrantyInfo,
            categoryId: validatedCategoryId,
            brandId: validatedBrandId,
            images:
              images.length > 0
                ? {
                    create: images.map((img, idx) => ({
                      url: img.url,
                      altText: img.altText || null,
                      isPrimary: img.isPrimary,
                      sortOrder: idx,
                    })),
                  }
                : undefined,
          },
        });

        if (stock > 0) {
          await tx.inventoryMovement.create({
            data: {
              productId: prod.id,
              type: InventoryMovementType.INITIAL,
              quantity: stock,
              previousStock: 0,
              newStock: stock,
              reason: 'Initial stock on product creation',
              createdByUserId: validUserId,
            },
          });
        }

        return prod;
      });
    } catch (prismaErr) {
      // Tier 2: Supabase REST fallback for Cloudflare Workers
      const sb = createAdminClient();
      if (!sb) throw prismaErr;

      const dupCheck = await checkDuplicateSkuOrSlugSupabase(sb, userProvidedSku, effectiveSlug);
      if (dupCheck.skuMatch) {
        return {
          error: dupCheck.error!,
          duplicateWarning: true,
          hasExactSkuConflict: true,
          duplicates:
            potentialDuplicates.length > 0
              ? potentialDuplicates
              : [
                  buildFallbackDuplicateMatch(
                    dupCheck.skuMatch,
                    'Exact SKU match',
                    { name, sku: userProvidedSku, slug: effectiveSlug },
                    { isExactSku: true, isExactSlug: false }
                  ),
                ],
        };
      }

      if (dupCheck.slugMatch) {
        if (!confirmDuplicate) {
          return {
            error: dupCheck.error!,
            duplicateWarning: true,
            hasExactSkuConflict: false,
            duplicates:
              potentialDuplicates.length > 0
                ? potentialDuplicates
                : [
                    buildFallbackDuplicateMatch(
                      dupCheck.slugMatch,
                      'Identical URL slug',
                      { name, sku: userProvidedSku, slug: effectiveSlug },
                      { isExactSku: false, isExactSlug: true }
                    ),
                  ],
          };
        }
        const skuSuffix = finalSku
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 16);
        effectiveSlug = `${effectiveSlug}-${skuSuffix || Date.now().toString(36).slice(-4)}`;
      }

      const [validatedCategoryId, validatedBrandId, resolvedUserId] = await Promise.all([
        ensureCategoryExistsInDb(categoryId),
        validateBrandId(brandId),
        getValidAdminUserId(session.userId),
      ]);
      validUserId = resolvedUserId;

      const now = new Date().toISOString();
      const productId = crypto.randomUUID();

      const { data: createdProd, error: prodErr } = await sb
        .from('products')
        .insert({
          id: productId,
          name,
          slug: effectiveSlug,
          sku: finalSku,
          barcode,
          description,
          sellingPrice,
          compareAtPrice,
          costPrice,
          stock,
          lowStockThreshold,
          isFeatured,
          isNewArrival,
          isBestSeller,
          isActive,
          warrantyInfo,
          categoryId: validatedCategoryId,
          brandId: validatedBrandId,
          createdAt: now,
          updatedAt: now,
        })
        .select('id, name, sku')
        .single();

      if (prodErr || !createdProd) {
        if (prodErr?.code === '23505') {
          return { error: `A product with SKU "${finalSku}" or slug "${effectiveSlug}" already exists.` };
        }
        throw new Error(prodErr?.message || 'Failed to create product.');
      }

      if (images.length > 0) {
        const imageRows = images.map((img, idx) => ({
          id: crypto.randomUUID(),
          productId: createdProd.id,
          url: img.url,
          altText: img.altText || null,
          isPrimary: img.isPrimary,
          sortOrder: idx,
          createdAt: now,
        }));
        const insertPayload = imageRows.length === 1 ? imageRows[0] : imageRows;
        const { error: imgErr } = await sb.from('product_images').insert(insertPayload);
        if (imgErr) {
          await sb.from('products').delete().eq('id', createdProd.id);
          throw new Error(imgErr.message || 'Failed to save product image.');
        }
      }

      if (stock > 0) {
        await sb.from('inventory_movements').insert({
          id: crypto.randomUUID(),
          productId: createdProd.id,
          type: InventoryMovementType.INITIAL,
          quantity: stock,
          previousStock: 0,
          newStock: stock,
          reason: 'Initial stock on product creation',
          createdByUserId: validUserId,
          createdAt: now,
        });
      }

      product = createdProd;
    }

    if (idempotencyKey.length >= 8 && product?.id) {
      recentCreateIdempotencyCache.set(idempotencyKey, {
        productId: product.id,
        expiresAt: Date.now() + 60_000,
      });
    }

    await recordAuditLog({
      userId: validUserId || undefined,
      action: 'PRODUCT_CREATE',
      entityType: 'Product',
      entityId: product.id,
      details: {
        name: product.name,
        sku: product.sku,
        barcode,
        price: sellingPrice,
        stock,
        imageCount: images.length,
      },
    });

    revalidateProductCaches(effectiveSlug);
    return { success: true, productId: product.id };
  } catch (error: any) {
    console.error('Failed to create product:', error);
    return { error: error.message || 'Failed to create product.' };
  }
}

export async function toggleProductActiveAction(productId: string, currentState: boolean) {
  const session = await requireAuth();

  try {
    let newState = !currentState;
    try {
      const updated = await prisma.product.update({
        where: { id: productId },
        data: { isActive: newState },
      });
      newState = updated.isActive;
    } catch (prismaErr) {
      const sb = createAdminClient();
      if (!sb) throw prismaErr;
      const { data: updated, error } = await sb
        .from('products')
        .update({ isActive: newState, updatedAt: new Date().toISOString() })
        .eq('id', productId)
        .select('isActive')
        .single();
      if (error || !updated) throw new Error(error?.message || 'Failed to update product status.');
      newState = updated.isActive;
    }

    await recordAuditLog({
      userId: session.userId,
      action: 'PRODUCT_TOGGLE_ACTIVE',
      entityType: 'Product',
      entityId: productId,
      details: { newState },
    });

    revalidateProductCaches();
    return { success: true };
  } catch (e: any) {
    return { error: e.message || 'Failed to update product status.' };
  }
}

export async function toggleProductFeaturedAction(productId: string, currentState: boolean) {
  const session = await requireAuth();

  try {
    let isFeatured = !currentState;
    try {
      const updated = await prisma.product.update({
        where: { id: productId },
        data: { isFeatured },
      });
      isFeatured = updated.isFeatured;
    } catch (prismaErr) {
      const sb = createAdminClient();
      if (!sb) throw prismaErr;
      const { data: updated, error } = await sb
        .from('products')
        .update({ isFeatured, updatedAt: new Date().toISOString() })
        .eq('id', productId)
        .select('isFeatured')
        .single();
      if (error || !updated) throw new Error(error?.message || 'Failed to update featured status.');
      isFeatured = updated.isFeatured;
    }

    await recordAuditLog({
      userId: session.userId,
      action: 'PRODUCT_TOGGLE_FEATURED',
      entityType: 'Product',
      entityId: productId,
      details: { newState: isFeatured },
    });

    revalidateProductCaches();
    return { success: true, isFeatured };
  } catch (e: any) {
    return { error: e.message || 'Failed to update featured status.' };
  }
}

export async function updateProductAction(productId: string, formData: FormData) {
  const session = await requireAuth();
  const { validation, data } = parseProductFormData(formData, true);

  if (!validation.success) {
    return {
      error: validation.error.errors.map((e) => `${e.path.join('.')}: ${e.message}`).join(', '),
    };
  }

  const {
    name,
    slug,
    sku,
    barcode,
    description,
    sellingPrice,
    compareAtPrice,
    costPrice,
    stock,
    lowStockThreshold,
    isFeatured,
    isNewArrival,
    isBestSeller,
    isActive,
    warrantyInfo,
    categoryId,
    brandId,
    imageUrl,
    images,
    hasExplicitImagesJson,
  } = data;

  try {
    let validUserId: string | null = null;
    let newStockVal = 0;
    let effectiveUpdateSku = sku || '';

    try {
      const current = await prisma.product.findUnique({
        where: { id: productId },
        include: { images: { orderBy: { sortOrder: 'asc' } } },
      });

      if (!current) {
        return { error: 'Product not found.' };
      }

      effectiveUpdateSku = sku || current.sku || generateAutoSku();

      const duplicate = await prisma.product.findFirst({
        where: {
          id: { not: productId },
          OR: [{ sku: effectiveUpdateSku }, { slug }],
        },
      });

      if (duplicate) {
        if (duplicate.sku === effectiveUpdateSku) {
          return { error: `This SKU (${effectiveUpdateSku}) is already in use by another product.` };
        }
        if (duplicate.slug === slug) {
          return { error: `This URL slug (${slug}) is already in use by another product.` };
        }
      }

      const [validatedCategoryId, validatedBrandId, resolvedUserId] = await Promise.all([
        ensureCategoryExistsInDb(categoryId),
        validateBrandId(brandId),
        getValidAdminUserId(session.userId),
      ]);
      validUserId = resolvedUserId;
      newStockVal = isNaN(stock) ? current.stock : Math.max(0, stock);

      await prisma.$transaction(async (tx) => {
        if (newStockVal !== current.stock) {
          const diff = newStockVal - current.stock;
          await tx.inventoryMovement.create({
            data: {
              productId,
              type: InventoryMovementType.ADJUSTMENT,
              quantity: diff,
              previousStock: current.stock,
              newStock: newStockVal,
              reason: 'Stock updated via Product Edit form',
              createdByUserId: validUserId,
            },
          });
        }

        if (hasExplicitImagesJson) {
          const existingById = new Map(current.images.map((img) => [img.id, img]));
          const existingByUrl = new Map(current.images.map((img) => [img.url, img]));
          const retainedIds = new Set<string>();

          const toUpdate: Array<{ id: string; img: ParsedProductImageInput; idx: number }> = [];
          const toCreate: Array<{ img: ParsedProductImageInput; idx: number }> = [];

          images.forEach((img, idx) => {
            const matched =
              (img.id && existingById.get(img.id)) ||
              (!img.id && existingByUrl.get(img.url) && !retainedIds.has(existingByUrl.get(img.url)!.id)
                ? existingByUrl.get(img.url)
                : undefined);

            if (matched) {
              retainedIds.add(matched.id);
              toUpdate.push({ id: matched.id, img, idx });
            } else {
              toCreate.push({ img, idx });
            }
          });

          const idsToDelete = current.images
            .filter((img) => !retainedIds.has(img.id))
            .map((img) => img.id);

          if (idsToDelete.length > 0) {
            await tx.productImage.deleteMany({
              where: { id: { in: idsToDelete }, productId },
            });
          }

          for (const item of toUpdate) {
            await tx.productImage.update({
              where: { id: item.id },
              data: {
                url: item.img.url,
                altText: item.img.altText ?? null,
                isPrimary: item.img.isPrimary,
                sortOrder: item.idx,
              },
            });
          }

          if (toCreate.length > 0) {
            await tx.productImage.createMany({
              data: toCreate.map((item) => ({
                productId,
                url: item.img.url,
                altText: item.img.altText ?? null,
                isPrimary: item.img.isPrimary,
                sortOrder: item.idx,
              })),
            });
          }
        } else if (imageUrl) {
          const primaryImg = current.images.find((img) => img.isPrimary) || current.images[0];
          if (primaryImg) {
            await tx.productImage.update({
              where: { id: primaryImg.id },
              data: { url: imageUrl },
            });
          } else {
            await tx.productImage.create({
              data: {
                productId,
                url: imageUrl,
                isPrimary: true,
                sortOrder: 0,
              },
            });
          }
        }

        await tx.product.update({
          where: { id: productId },
          data: {
            name,
            slug,
            sku: effectiveUpdateSku,
            barcode,
            description,
            sellingPrice,
            compareAtPrice,
            costPrice,
            stock: newStockVal,
            lowStockThreshold,
            isFeatured,
            isNewArrival,
            isBestSeller,
            isActive,
            warrantyInfo,
            categoryId: validatedCategoryId,
            brandId: validatedBrandId,
          },
        });
      });
    } catch (prismaErr) {
      // Tier 2: Supabase REST fallback
      const sb = createAdminClient();
      if (!sb) throw prismaErr;

      const { data: current, error: fetchErr } = await sb
        .from('products')
        .select('id, sku, stock, images:product_images(id, url, altText, isPrimary, sortOrder)')
        .eq('id', productId)
        .maybeSingle();

      if (fetchErr) throw new Error(fetchErr.message);
      if (!current) {
        return { error: 'Product not found.' };
      }

      effectiveUpdateSku = sku || current.sku || generateAutoSku();

      const dupCheck = await checkDuplicateSkuOrSlugSupabase(
        sb,
        sku ? effectiveUpdateSku : null,
        slug,
        productId
      );
      if (dupCheck.error) {
        return { error: dupCheck.error };
      }

      const [validatedCategoryId, validatedBrandId, resolvedUserId] = await Promise.all([
        ensureCategoryExistsInDb(categoryId),
        validateBrandId(brandId),
        getValidAdminUserId(session.userId),
      ]);
      validUserId = resolvedUserId;
      newStockVal = isNaN(stock) ? current.stock : Math.max(0, stock);
      const now = new Date().toISOString();

      const { error: updateErr } = await sb
        .from('products')
        .update({
          name,
          slug,
          sku: effectiveUpdateSku,
          barcode,
          description,
          sellingPrice,
          compareAtPrice,
          costPrice,
          stock: newStockVal,
          lowStockThreshold,
          isFeatured,
          isNewArrival,
          isBestSeller,
          isActive,
          warrantyInfo,
          categoryId: validatedCategoryId,
          brandId: validatedBrandId,
          updatedAt: now,
        })
        .eq('id', productId);

      if (updateErr) throw new Error(updateErr.message);

      if (newStockVal !== current.stock) {
        const diff = newStockVal - current.stock;
        await sb.from('inventory_movements').insert({
          id: crypto.randomUUID(),
          productId,
          type: InventoryMovementType.ADJUSTMENT,
          quantity: diff,
          previousStock: current.stock,
          newStock: newStockVal,
          reason: 'Stock updated via Product Edit form',
          createdByUserId: validUserId,
          createdAt: now,
        });
      }

      const existingImages = Array.isArray(current.images) ? current.images : [];

      if (hasExplicitImagesJson) {
        const existingById = new Map<string, any>(existingImages.map((img: any) => [img.id, img]));
        const existingByUrl = new Map<string, any>(existingImages.map((img: any) => [img.url, img]));
        const retainedIds = new Set<string>();

        const toUpdate: Array<{ id: string; img: ParsedProductImageInput; idx: number }> = [];
        const toCreate: Array<{ img: ParsedProductImageInput; idx: number }> = [];

        images.forEach((img, idx) => {
          const matched =
            (img.id && existingById.get(img.id)) ||
            (!img.id && existingByUrl.get(img.url) && !retainedIds.has(existingByUrl.get(img.url).id)
              ? existingByUrl.get(img.url)
              : undefined);

          if (matched) {
            retainedIds.add(matched.id);
            toUpdate.push({ id: matched.id, img, idx });
          } else {
            toCreate.push({ img, idx });
          }
        });

        const idsToDelete = existingImages
          .filter((img: any) => img?.id && !retainedIds.has(img.id))
          .map((img: any) => img.id);

        if (idsToDelete.length > 0) {
          await sb.from('product_images').delete().in('id', idsToDelete);
        }

        for (const item of toUpdate) {
          await sb
            .from('product_images')
            .update({
              url: item.img.url,
              altText: item.img.altText ?? null,
              isPrimary: item.img.isPrimary,
              sortOrder: item.idx,
            })
            .eq('id', item.id);
        }

        if (toCreate.length > 0) {
          const newRows = toCreate.map((item) => ({
            id: crypto.randomUUID(),
            productId,
            url: item.img.url,
            altText: item.img.altText ?? null,
            isPrimary: item.img.isPrimary,
            sortOrder: item.idx,
            createdAt: now,
          }));
          const insertPayload = newRows.length === 1 ? newRows[0] : newRows;
          await sb.from('product_images').insert(insertPayload);
        }
      } else if (imageUrl) {
        const primaryImg = existingImages.find((img: any) => img.isPrimary) || existingImages[0];
        if (primaryImg) {
          await sb.from('product_images').update({ url: imageUrl }).eq('id', primaryImg.id);
        } else {
          await sb.from('product_images').insert({
            id: crypto.randomUUID(),
            productId,
            url: imageUrl,
            isPrimary: true,
            sortOrder: 0,
            createdAt: now,
          });
        }
      }
    }

    await recordAuditLog({
      userId: validUserId || undefined,
      action: 'PRODUCT_UPDATE',
      entityType: 'Product',
      entityId: productId,
      details: {
        name,
        sku: effectiveUpdateSku,
        barcode,
        price: sellingPrice,
        stock: newStockVal,
        ...(hasExplicitImagesJson ? { imageCount: images.length } : {}),
      },
    });

    revalidateProductCaches(slug);
    return { success: true, productId };
  } catch (error: any) {
    console.error('Failed to update product:', error);
    return { error: error.message || 'Failed to update product.' };
  }
}

export async function deleteProductAction(productId: string) {
  const session = await requireAuth();

  try {
    let productInfo: { id: string; name: string; sku: string; slug: string } | null = null;

    try {
      const product = await prisma.product.findUnique({
        where: { id: productId },
        select: { id: true, name: true, sku: true, slug: true },
      });

      if (!product) {
        return { error: 'Product not found.' };
      }

      await prisma.$transaction(async (tx) => {
        await tx.orderItem.updateMany({ where: { productId }, data: { productId: null } });
        await tx.offer.updateMany({ where: { productId }, data: { productId: null } });
        await tx.wishlistItem.deleteMany({ where: { productId } });
        await tx.stockReservation.deleteMany({ where: { productId } });

        const reviews = await tx.review.findMany({
          where: { productId },
          select: { id: true },
        });
        if (reviews.length > 0) {
          await tx.reviewImage.deleteMany({
            where: { reviewId: { in: reviews.map((r) => r.id) } },
          });
          await tx.review.deleteMany({ where: { productId } });
        }

        await tx.productSpecification.deleteMany({ where: { productId } });
        await tx.productVariant.deleteMany({ where: { productId } });
        await tx.inventoryMovement.deleteMany({ where: { productId } });
        await tx.productImage.deleteMany({ where: { productId } });
        await tx.product.delete({ where: { id: productId } });
      });

      productInfo = product;
    } catch (prismaErr) {
      // Tier 2: Supabase REST fallback
      const sb = createAdminClient();
      if (!sb) throw prismaErr;

      const { data: product, error: fetchErr } = await sb
        .from('products')
        .select('id, name, sku, slug')
        .eq('id', productId)
        .maybeSingle();

      if (fetchErr) throw new Error(fetchErr.message);
      if (!product) {
        return { error: 'Product not found.' };
      }

      await sb.from('order_items').update({ productId: null }).eq('productId', productId);
      await sb.from('offers').update({ productId: null }).eq('productId', productId);
      await sb.from('wishlist_items').delete().eq('productId', productId);
      await sb.from('stock_reservations').delete().eq('productId', productId);

      const { data: reviews } = await sb.from('reviews').select('id').eq('productId', productId);
      if (reviews && reviews.length > 0) {
        const reviewIds = reviews.map((r: any) => r.id);
        await sb.from('review_images').delete().in('reviewId', reviewIds);
        await sb.from('reviews').delete().eq('productId', productId);
      }

      await Promise.all([
        sb.from('product_specifications').delete().eq('productId', productId),
        sb.from('product_variants').delete().eq('productId', productId),
        sb.from('inventory_movements').delete().eq('productId', productId),
        sb.from('product_images').delete().eq('productId', productId),
      ]);

      const { error: delErr } = await sb.from('products').delete().eq('id', productId);
      if (delErr) throw new Error(delErr.message);

      productInfo = product;
    }

    await recordAuditLog({
      userId: session.userId,
      action: 'PRODUCT_DELETE',
      entityType: 'Product',
      entityId: productId,
      details: { name: productInfo.name, sku: productInfo.sku },
    });

    revalidateProductCaches();
    return { success: true };
  } catch (e: any) {
    console.error('Failed to delete product:', e);
    return { error: e.message || 'Failed to delete product.' };
  }
}
