import prisma from '@/lib/db';
import { createAdminClient } from '@/lib/supabase/admin';

export interface DuplicateCheckInput {
  name: string;
  sku?: string | null;
  slug?: string;
  barcode?: string | null;
  brandId?: string | null;
  brandName?: string | null;
  categoryId?: string | null;
}

export interface DuplicateCandidateRecord {
  id: string;
  name: string;
  sku: string;
  slug: string;
  barcode?: string | null;
  sellingPrice: number | string;
  stock: number;
  isActive?: boolean;
  brandId?: string | null;
  categoryId?: string | null;
  brand?: { id?: string; name: string } | null;
  category?: { id?: string; name: string } | null;
  images?: Array<{ url: string; isPrimary?: boolean | null; sortOrder?: number | null }>;
}

export interface DuplicateProductMatch {
  id: string;
  name: string;
  sku: string;
  slug: string;
  barcode: string | null;
  sellingPrice: number;
  stock: number;
  isActive: boolean;
  brandName: string | null;
  categoryName: string | null;
  imageUrl: string | null;
  matchReasons: string[];
  isExactSku: boolean;
  isExactSlug: boolean;
  score: number;
}

const STOP_WORDS = new Set([
  'is',
  'a',
  'an',
  'the',
  'with',
  'for',
  'and',
  'or',
  'in',
  'on',
  'at',
  'of',
  'to',
  'by',
  'from',
  'new',
  'brand',
  'official',
  'genuine',
  'original',
  'authentic',
]);

const EXCLUSIVE_TIER_MODIFIERS = new Set([
  'pro',
  'plus',
  'max',
  'ultra',
  'lite',
  'mini',
  'ti',
  'super',
  'xt',
  'xtx',
  'se',
  'fe',
]);

const FORM_FACTOR_TOKENS = new Set([
  'bullet',
  'dome',
  'eyeball',
  'turret',
  'ptz',
  'cube',
  'wired',
  'wireless',
  'mechanical',
  'membrane',
]);

const COLOR_TOKENS = new Set([
  'black',
  'white',
  'silver',
  'grey',
  'gray',
  'blue',
  'red',
  'gold',
  'green',
  'pink',
]);

// Generic spec tokens that contain letters + digits so we don't mistake them for unique model part codes
const GENERIC_SPEC_PATTERNS = [
  /^\d+(?:\.\d+)?(?:gb|tb|mb|kb)$/i,
  /^\d+(?:\.\d+)?(?:mp|ch|k|p|hz|khz|mhz|ghz)$/i,
  /^\d+(?:\.\d+)?(?:w|va|mah|wh|v|a)$/i,
  /^\d+(?:\.\d+)?(?:mm|cm|m|inch|in|ft)$/i,
  /^\d+(?:st|nd|rd|th)$/i,
  /^ddr[23456]x?$/i,
  /^gddr[56]x?$/i,
  /^lpddr[45]x?$/i,
  /^usb[234](?:\.\d)?$/i,
  /^cat[5678]e?$/i,
  /^wifi[4567]e?$/i,
  /^pcie[345](?:\.\d)?$/i,
  /^ip\d{2}$/i,
  /^[23]dnr$/i,
  /^(?:ac|ax|be|n)\d{3,5}$/i,
  /^m\.?2$/i,
  /^2\.5$/i,
  /^3\.5$/i,
  /^x\d+$/i,
];

interface ProductSignature {
  normalizedTitle: string;
  coreTokens: string[];
  capacities: Set<string>;
  dimensions: Map<string, Set<string>>;
  tiers: Set<string>;
  formFactors: Set<string>;
  colors: Set<string>;
  titlePartCodes: Set<string>;
  allPartCodes: Set<string>;
  seriesNumbers: Set<string>;
}

function normalizeIdentifier(val?: string | null): string {
  return (val || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function normalizeTitleText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/["”″]/g, ' inch ')
    .replace(/(\d+(?:\.\d+)?)\s*-\s*(port|ports|ch|channel|channels|inch|mp|gb|tb|hz)\b/gi, '$1 $2')
    .replace(/[×]/g, 'x')
    .replace(/[^a-z0-9.\-\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function setsEqual(a: Set<string>, b: Set<string>): boolean {
  if (a.size !== b.size) return false;
  let allMatch = true;
  a.forEach((val) => {
    if (!b.has(val)) allMatch = false;
  });
  return allMatch;
}

function setsIntersect(a: Set<string>, b: Set<string>): boolean {
  let found = false;
  a.forEach((val) => {
    if (b.has(val)) found = true;
  });
  return found;
}

function isGenericSpecToken(token: string): boolean {
  return GENERIC_SPEC_PATTERNS.some((re) => re.test(token));
}

export function extractProductSignature(name: string, sku?: string | null): ProductSignature {
  const normalized = normalizeTitleText(name);
  const capacities = new Set<string>();
  const dimensions = new Map<string, Set<string>>();
  const tiers = new Set<string>();
  const formFactors = new Set<string>();
  const colors = new Set<string>();
  const titlePartCodes = new Set<string>();
  const allPartCodes = new Set<string>();
  const seriesNumbers = new Set<string>();

  const addDim = (key: string, val: string) => {
    if (!dimensions.has(key)) dimensions.set(key, new Set());
    dimensions.get(key)!.add(val);
  };

  // 1. Storage & RAM capacities (e.g. "8 GB", "256GB", "1 TB")
  const capRegex = /\b(\d+(?:\.\d+)?)\s*(gb|tb)\b/gi;
  let match: RegExpExecArray | null;
  while ((match = capRegex.exec(normalized)) !== null) {
    capacities.add(`${match[1]}${match[2].toLowerCase()}`);
  }

  // 2. Camera megapixels, DVR/NVR channels, ports, display sizes, refresh rates, power ratings
  const unitPatterns: Array<[string, RegExp]> = [
    ['mp', /\b(\d+(?:\.\d+)?)\s*mp\b/gi],
    ['ch', /\b(\d+)\s*(?:ch|channel|channels)\b/gi],
    ['port', /\b(\d+)\s*(?:port|ports)\b/gi],
    ['inch', /\b(\d+(?:\.\d+)?)\s*(?:inch|in)\b/gi],
    ['hz', /\b(\d+)\s*hz\b/gi],
    ['va', /\b(\d+)\s*va\b/gi],
    ['watt', /\b(\d+)\s*w\b/gi],
    ['ddr', /\b(ddr[23456]x?)\b/gi],
    ['cpuFamily', /\b(i[3579]|ryzen\s*[3579]|celeron|pentium|athlon)\b/gi],
    ['cpuGen', /\b(\d{1,2})(?:st|nd|rd|th)\s*gen\b/gi],
    ['genPrefix', /\bgen\s*(\d{1,2})\b/gi],
    ['laptopGen', /\b(g\d{1,2})\b/gi],
  ];

  for (const [dimKey, regex] of unitPatterns) {
    while ((match = regex.exec(normalized)) !== null) {
      const normalizedKey = dimKey === 'genPrefix' ? 'cpuGen' : dimKey;
      addDim(normalizedKey, match[1].replace(/\s+/g, ''));
    }
  }

  // 3. Token-level analysis
  const rawTokens = normalized.split(' ').filter(Boolean);
  const coreTokens: string[] = [];

  for (let i = 0; i < rawTokens.length; i++) {
    const tok = rawTokens[i].replace(/^[.\-]+|[.\-]+$/g, '');
    if (!tok) continue;

    if (EXCLUSIVE_TIER_MODIFIERS.has(tok)) {
      tiers.add(tok);
    }
    if (FORM_FACTOR_TOKENS.has(tok)) {
      formFactors.add(tok);
    }
    if (COLOR_TOKENS.has(tok)) {
      colors.add(tok);
    }

    // Check for hardware model/part code: contains both letter and digit, not a generic spec unit
    const hasLetter = /[a-z]/.test(tok);
    const hasDigit = /\d/.test(tok);
    if (hasLetter && hasDigit && !isGenericSpecToken(tok)) {
      // Short series tokens like c6, c64, c80, ax53, g8 vs full part codes like ds-2ce10df0t-f, vp228he
      if (tok.length >= 5 || tok.includes('-')) {
        titlePartCodes.add(tok);
        allPartCodes.add(tok);
      } else if (tok.length >= 2) {
        seriesNumbers.add(tok);
      }
    } else if (/^\d{3,4}$/.test(tok)) {
      // Standalone 3-4 digit model numbers (e.g. ProBook 430 vs 440, Samsung 970 vs 980)
      // Exclude resolution numbers like 1080, 1920, 2160, 1440 or years
      const nextTok = rawTokens[i + 1] || '';
      const isFollowedByUnit = /^(gb|tb|mb|mp|ch|port|ports|inch|in|hz|va|w|mah|mm|m)$/i.test(nextTok);
      const isCommonResolution = /^(720|1080|1440|1920|2160|3840|2024|2025|2026)$/.test(tok);
      if (!isFollowedByUnit && !isCommonResolution) {
        seriesNumbers.add(tok);
      }
    }

    if (!STOP_WORDS.has(tok) && tok.length > 1) {
      coreTokens.push(tok);
    }
  }

  // Also include SKU in allPartCodes for positive cross-matching (e.g. SKU matching model in title),
  // without treating different store-assigned SKUs as a title model conflict.
  if (sku) {
    const cleanSku = sku.trim().toLowerCase();
    if (
      cleanSku.length >= 5 &&
      cleanSku.length <= 32 &&
      !/\s/.test(cleanSku) &&
      /[a-z]/.test(cleanSku) &&
      /\d/.test(cleanSku) &&
      !isGenericSpecToken(cleanSku)
    ) {
      allPartCodes.add(cleanSku);
    }
  }

  return {
    normalizedTitle: coreTokens.join(' '),
    coreTokens,
    capacities,
    dimensions,
    tiers,
    formFactors,
    colors,
    titlePartCodes,
    allPartCodes,
    seriesNumbers,
  };
}

export function hasConflictingSpecsOrModels(a: ProductSignature, b: ProductSignature): boolean {
  // 1. Exclusive tier modifiers (e.g., "980" vs "980 Pro", "RTX 4060" vs "RTX 4060 Ti")
  if (!setsEqual(a.tiers, b.tiers)) {
    return true;
  }

  // 2. Storage / RAM capacities: if both specify capacities and they don't match (e.g. 8GB/256GB vs 16GB/512GB, 500GB vs 1TB)
  if (a.capacities.size > 0 && b.capacities.size > 0 && !setsEqual(a.capacities, b.capacities)) {
    return true;
  }

  // 3. Form factors (e.g. Bullet vs Dome vs Eyeball, Wired vs Wireless)
  if (a.formFactors.size > 0 && b.formFactors.size > 0 && !setsEqual(a.formFactors, b.formFactors)) {
    return true;
  }

  // 4. Colors: if both specify color and they differ
  if (a.colors.size > 0 && b.colors.size > 0 && !setsEqual(a.colors, b.colors)) {
    return true;
  }

  // 5. Dimensioned specs (MP, CH, ports, screen size, refresh rate, DDR, CPU family/gen, laptop G-gen)
  a.dimensions.forEach((aVals, key) => {
    const bVals = b.dimensions.get(key);
    if (aVals.size > 0 && bVals && bVals.size > 0 && !setsEqual(aVals, bVals)) {
      // Mark conflict via return flag
    }
  });
  for (const key of Array.from(a.dimensions.keys())) {
    const aVals = a.dimensions.get(key)!;
    const bVals = b.dimensions.get(key);
    if (aVals.size > 0 && bVals && bVals.size > 0 && !setsEqual(aVals, bVals)) {
      return true;
    }
  }

  // 6. Strong hardware part codes extracted from product titles (e.g. HAC-T1A21P-U-IL-A vs HAC-B1A21P-U-IL-A, i5-12400 vs i5-12400F)
  if (a.titlePartCodes.size > 0 && b.titlePartCodes.size > 0) {
    if (!setsIntersect(a.titlePartCodes, b.titlePartCodes)) {
      return true;
    }
  }

  // 7. Short series numbers (e.g. ProBook 430 vs 440, Samsung 970 vs 980, Archer C6 vs C64)
  if (a.seriesNumbers.size > 0 && b.seriesNumbers.size > 0 && !setsEqual(a.seriesNumbers, b.seriesNumbers)) {
    return true;
  }

  return false;
}

function computeTokenDiceSimilarity(tokensA: string[], tokensB: string[]): { dice: number; sharedCount: number } {
  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  if (setA.size === 0 || setB.size === 0) return { dice: 0, sharedCount: 0 };

  let shared = 0;
  setA.forEach((t) => {
    if (setB.has(t)) shared++;
  });

  const dice = (2 * shared) / (setA.size + setB.size);
  return { dice, sharedCount: shared };
}

function resolvePrimaryImageUrl(
  images?: Array<{ url: string; isPrimary?: boolean | null; sortOrder?: number | null }>
): string | null {
  if (!Array.isArray(images) || images.length === 0) return null;
  const primary = images.find((img) => img.isPrimary);
  if (primary?.url) return primary.url;
  const sorted = [...images].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  return sorted[0]?.url || null;
}

/**
 * Pure server-side evaluation of potential duplicate matches against candidate records.
 */
export function evaluateDuplicateMatches(
  input: DuplicateCheckInput,
  candidates: DuplicateCandidateRecord[],
  excludeProductId?: string
): DuplicateProductMatch[] {
  const normSku = normalizeIdentifier(input.sku);
  const normSlug = normalizeIdentifier(input.slug);
  const normBarcode = normalizeIdentifier(input.barcode);
  const inputSig = extractProductSignature(input.name, input.sku);

  const matches: DuplicateProductMatch[] = [];

  for (const cand of candidates) {
    if (!cand || !cand.id) continue;
    if (excludeProductId && cand.id === excludeProductId) continue;

    const reasons: string[] = [];
    let score = 0;

    const candSku = normalizeIdentifier(cand.sku);
    const candSlug = normalizeIdentifier(cand.slug);
    const candBarcode = normalizeIdentifier(cand.barcode);

    const isExactSku = Boolean(normSku && candSku && normSku === candSku);
    const isExactSlug = Boolean(normSlug && candSlug && normSlug === candSlug);
    const isExactBarcode = Boolean(normBarcode && candBarcode && normBarcode === candBarcode);

    if (isExactSku) {
      reasons.push('Exact SKU match');
      score = Math.max(score, 100);
    }

    if (isExactBarcode) {
      reasons.push('Exact barcode match');
      score = Math.max(score, 98);
    }

    const candSig = extractProductSignature(cand.name || '', cand.sku);

    if (
      inputSig.normalizedTitle &&
      candSig.normalizedTitle &&
      inputSig.normalizedTitle === candSig.normalizedTitle
    ) {
      reasons.push('Identical product name');
      score = Math.max(score, 96);
    } else if (isExactSlug) {
      reasons.push('Identical URL slug');
      score = Math.max(score, 95);
    } else {
      // Check brand mismatch guard before fuzzy matching
      const brandConflict =
        Boolean(input.brandId && cand.brandId && input.brandId !== cand.brandId) ||
        Boolean(
          input.brandName &&
            cand.brand?.name &&
            normalizeIdentifier(input.brandName) !== normalizeIdentifier(cand.brand.name)
        );

      if (!brandConflict && !hasConflictingSpecsOrModels(inputSig, candSig)) {
        // Check shared strong model/part number (e.g. DS-2CE10DF0T-F, HAC-T1A21P-U-IL-A, VP228HE)
        const sharedPartCodes: string[] = [];
        inputSig.allPartCodes.forEach((code) => {
          if (candSig.allPartCodes.has(code)) {
            sharedPartCodes.push(code.toUpperCase());
          }
        });

        if (sharedPartCodes.length > 0) {
          reasons.push(`Matching model code (${sharedPartCodes[0]})`);
          score = Math.max(score, 92);
        } else {
          const { dice, sharedCount } = computeTokenDiceSimilarity(
            inputSig.coreTokens,
            candSig.coreTokens
          );
          if (dice >= 0.84 && sharedCount >= 3) {
            reasons.push('Similar product name & specifications');
            score = Math.max(score, Math.round(dice * 90));
          }
        }
      }
    }

    if (reasons.length > 0) {
      matches.push({
        id: cand.id,
        name: cand.name || cand.sku || 'Existing Product',
        sku: cand.sku || '',
        slug: cand.slug || '',
        barcode: cand.barcode || null,
        sellingPrice: Number(cand.sellingPrice || 0),
        stock: Number(cand.stock ?? 0),
        isActive: cand.isActive ?? true,
        brandName: cand.brand?.name || null,
        categoryName: cand.category?.name || null,
        imageUrl: resolvePrimaryImageUrl(cand.images),
        matchReasons: reasons,
        isExactSku,
        isExactSlug,
        score,
      });
    }
  }

  return matches.sort((a, b) => b.score - a.score).slice(0, 5);
}

/**
 * Fetches candidate products from Prisma (Tier 1) or Supabase REST (Tier 2)
 * and evaluates potential duplicates on the server.
 */
export async function findPotentialDuplicateProducts(
  input: DuplicateCheckInput,
  options?: { excludeProductId?: string }
): Promise<DuplicateProductMatch[]> {
  const excludeId = options?.excludeProductId;
  const sig = extractProductSignature(input.name, input.sku);

  // Pick up to 3 distinctive search tokens (preferring part codes or longer tokens) to narrow DB scan
  const searchTokens = Array.from(
    new Set([
      ...Array.from(sig.allPartCodes),
      ...sig.coreTokens.filter((t) => t.length >= 3).slice(0, 3),
    ])
  ).slice(0, 4);

  // Tier 1: Prisma
  try {
    const orConditions: any[] = [];
    if (input.sku?.trim()) {
      orConditions.push({ sku: { equals: input.sku.trim(), mode: 'insensitive' } });
    }
    if (input.slug?.trim()) {
      orConditions.push({ slug: { equals: input.slug.trim(), mode: 'insensitive' } });
    }
    if (input.barcode?.trim()) {
      orConditions.push({ barcode: { equals: input.barcode.trim(), mode: 'insensitive' } });
    }
    if (input.brandId) {
      orConditions.push({ brandId: input.brandId });
    }
    if (input.categoryId) {
      orConditions.push({ categoryId: input.categoryId });
    }
    for (const tok of searchTokens) {
      orConditions.push({ name: { contains: tok, mode: 'insensitive' } });
      orConditions.push({ sku: { contains: tok, mode: 'insensitive' } });
    }

    const candidates = await prisma.product.findMany({
      where: {
        ...(excludeId ? { id: { not: excludeId } } : {}),
        ...(orConditions.length > 0 ? { OR: orConditions } : {}),
      },
      select: {
        id: true,
        name: true,
        sku: true,
        slug: true,
        barcode: true,
        sellingPrice: true,
        stock: true,
        isActive: true,
        brandId: true,
        categoryId: true,
        brand: { select: { id: true, name: true } },
        category: { select: { id: true, name: true } },
        images: {
          select: { url: true, isPrimary: true, sortOrder: true },
          orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }],
          take: 1,
        },
      },
      take: 200,
    });

    return evaluateDuplicateMatches(input, candidates as unknown as DuplicateCandidateRecord[], excludeId);
  } catch {
    // Fall through to Tier 2: Supabase REST
  }

  // Tier 2: Supabase REST fallback
  const sb = createAdminClient();
  if (sb) {
    try {
      let query: any = sb
        .from('products')
        .select(
          'id, name, sku, slug, barcode, sellingPrice, stock, isActive, brandId, categoryId, brand:brands(id, name), category:categories(id, name), images:product_images(url, isPrimary, sortOrder)'
        );

      if (excludeId && typeof query.neq === 'function') {
        query = query.neq('id', excludeId);
      }

      const { data, error } = await query.limit(300);
      if (!error && Array.isArray(data)) {
        return evaluateDuplicateMatches(input, data as DuplicateCandidateRecord[], excludeId);
      }
    } catch {
      // Graceful fallback
    }
  }

  return [];
}
