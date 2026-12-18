'use client';

import React, { useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { createProductAction } from '@/app/admin/(dashboard)/products/actions';
import type { DuplicateProductMatch } from '@/lib/products/duplicate-detection';
import ProductImagesManager from '@/components/admin/ProductImagesManager';
import {
  Loader2,
  AlertCircle,
  CheckCircle2,
  AlertTriangle,
  Pencil,
  ArrowRight,
  Package,
} from 'lucide-react';
import { DEFAULT_CATEGORIES } from '@/lib/categories-data';

interface NewProductFormProps {
  categories: Array<{ id: string; name: string }>;
  brands: Array<{ id: string; name: string }>;
}

function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `prod_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
}

export default function NewProductForm({ categories, brands }: NewProductFormProps) {
  const router = useRouter();
  const availableCategories =
    categories && categories.length > 0 ? categories : DEFAULT_CATEGORIES;

  const formRef = useRef<HTMLFormElement>(null);
  const skuInputRef = useRef<HTMLInputElement>(null);
  const submittingRef = useRef(false);

  const [idempotencyKey] = useState<string>(() => generateIdempotencyKey());
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [isImageUploading, setIsImageUploading] = useState(false);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [sku, setSku] = useState('');

  const [duplicateMatches, setDuplicateMatches] = useState<DuplicateProductMatch[]>([]);
  const [hasExactSkuConflict, setHasExactSkuConflict] = useState(false);

  const handleNameChange = (val: string) => {
    setName(val);
    const generatedSlug = val
      .toLowerCase()
      .replace(/[^\w\s-]/g, '')
      .replace(/[\s_-]+/g, '-')
      .replace(/^-+|-+$/g, '');
    setSlug(generatedSlug);
    if (duplicateMatches.length > 0) {
      setDuplicateMatches([]);
      setHasExactSkuConflict(false);
    }
  };

  const executeSave = async (confirmDuplicate: boolean) => {
    if (!formRef.current || submittingRef.current || isImageUploading) return;

    submittingRef.current = true;
    setError(null);
    setSuccess(null);
    setLoading(true);

    try {
      const formData = new FormData(formRef.current);
      formData.set('idempotencyKey', idempotencyKey);
      if (confirmDuplicate) {
        formData.set('confirmDuplicate', 'true');
      } else {
        formData.delete('confirmDuplicate');
      }

      const result: any = await createProductAction(formData);

      if (result?.duplicateWarning && Array.isArray(result.duplicates) && result.duplicates.length > 0) {
        setDuplicateMatches(result.duplicates);
        setHasExactSkuConflict(Boolean(result.hasExactSkuConflict));
        setError(null);
        setLoading(false);
        submittingRef.current = false;
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      if (result?.error) {
        setError(result.error);
        setLoading(false);
        submittingRef.current = false;
        return;
      }

      setDuplicateMatches([]);
      setSuccess('Product created successfully!');
      setLoading(false);
      // Keep submittingRef.current = true during navigation so repeated clicks cannot re-submit
      setTimeout(() => {
        router.push('/admin/products');
      }, 600);
    } catch (err: any) {
      setError(err?.message || 'An unexpected error occurred while saving.');
      setLoading(false);
      submittingRef.current = false;
    }
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    await executeSave(false);
  };

  const handleContinueDespiteDuplicate = async () => {
    if (hasExactSkuConflict) {
      setDuplicateMatches([]);
      setHasExactSkuConflict(false);
      setError('Please enter a unique SKU code before continuing to add this product.');
      skuInputRef.current?.focus();
      return;
    }
    await executeSave(true);
  };

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="space-y-6 text-xs sm:text-sm">
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />

      {/* Potential Duplicate Product Warning Panel */}
      {duplicateMatches.length > 0 && (
        <div
          role="alert"
          className="rounded-2xl border-2 border-amber-300 bg-amber-50/90 p-5 space-y-4 shadow-sm animate-in fade-in"
        >
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-xl bg-amber-100 text-amber-700 border border-amber-200 shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h3 className="text-sm sm:text-base font-extrabold text-amber-950">
                Potential Duplicate Product Detected
              </h3>
              <p className="text-xs text-amber-900/90 leading-relaxed">
                {hasExactSkuConflict
                  ? `An existing product already uses SKU "${sku}". You can view/edit the existing product below, or enter a distinct SKU if this is a genuinely different model or variant.`
                  : 'We found existing catalog item(s) matching this product. Review the match below to avoid accidental duplicates, or continue if this is a genuinely different product.'}
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            {duplicateMatches.map((dup) => (
              <div
                key={dup.id}
                className="bg-white rounded-xl border border-amber-200 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="relative w-14 h-14 rounded-lg bg-slate-50 border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center">
                    {dup.imageUrl ? (
                      <Image
                        src={dup.imageUrl}
                        alt={dup.name}
                        fill
                        sizes="56px"
                        unoptimized
                        className="object-contain p-1"
                      />
                    ) : (
                      <Package className="w-5 h-5 text-slate-400" />
                    )}
                  </div>

                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-slate-900 text-xs sm:text-sm truncate">
                        {dup.name}
                      </span>
                      {dup.matchReasons.map((reason, rIdx) => (
                        <span
                          key={rIdx}
                          className="text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-200 px-2 py-0.5 rounded-full"
                        >
                          {reason}
                        </span>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600">
                      <span className="font-mono font-semibold text-slate-800">
                        SKU: {dup.sku}
                      </span>
                      {dup.barcode && (
                        <span className="font-mono">Barcode: {dup.barcode}</span>
                      )}
                      {dup.brandName && <span>Brand: {dup.brandName}</span>}
                      {dup.categoryName && <span>Category: {dup.categoryName}</span>}
                      <span className="font-bold text-slate-900">
                        ৳{Number(dup.sellingPrice).toLocaleString('en-BD')}
                      </span>
                      <span>Stock: {dup.stock}</span>
                    </div>
                  </div>
                </div>

                <Link
                  href={`/admin/products/${dup.id}/edit`}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#2A3B97] hover:bg-[#212F7A] text-white font-bold text-xs shrink-0 transition shadow-2xs"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>View / Edit Existing Product</span>
                </Link>
              </div>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2.5 pt-2 border-t border-amber-200/80">
            <Link
              href={`/admin/products/${duplicateMatches[0].id}/edit`}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-white border border-amber-300 text-amber-950 hover:bg-amber-100 font-bold text-xs transition"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>View / Edit Existing Product</span>
            </Link>

            <button
              type="button"
              disabled={loading}
              onClick={handleContinueDespiteDuplicate}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs transition disabled:opacity-50"
            >
              {loading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Saving Product...</span>
                </>
              ) : (
                <>
                  <span>
                    {hasExactSkuConflict
                      ? 'Update Unique SKU to Continue'
                      : 'Continue Adding Product'}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 flex items-center gap-2">
          <AlertCircle className="w-5 h-5 flex-shrink-0 text-red-600" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 flex items-center gap-2 animate-in fade-in">
          <CheckCircle2 className="w-5 h-5 flex-shrink-0 text-emerald-600" />
          <span className="font-semibold">{success}</span>
        </div>
      )}

      {/* Row 1: Basic Information */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block font-bold text-slate-700 mb-1.5">Product Name *</label>
          <input
            type="text"
            name="name"
            required
            value={name}
            onChange={(e) => handleNameChange(e.target.value)}
            placeholder="e.g. Hikvision 2MP ColorVu Bullet Camera"
            className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 outline-none focus:border-brand"
          />
        </div>

        <div>
          <label className="block font-bold text-slate-700 mb-1.5">URL Slug *</label>
          <input
            type="text"
            name="slug"
            required
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
            placeholder="hikvision-2mp-colorvu-bullet-camera"
            className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 outline-none focus:border-brand font-mono text-xs"
          />
        </div>
      </div>

      {/* Row 2: Optional SKU & Optional Barcode */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block font-bold text-slate-700 mb-1.5">SKU Code (Optional)</label>
          <input
            ref={skuInputRef}
            type="text"
            name="sku"
            value={sku}
            onChange={(e) => {
              setSku(e.target.value);
              if (hasExactSkuConflict) {
                setHasExactSkuConflict(false);
              }
            }}
            placeholder="Auto-generated if left blank (e.g. DS-2CE10DF0T-F)"
            className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 outline-none focus:border-brand font-mono"
          />
        </div>

        <div>
          <label className="block font-bold text-slate-700 mb-1.5">Barcode (Optional)</label>
          <input
            type="text"
            name="barcode"
            placeholder="Leave blank if unavailable (e.g. 6941264000000)"
            className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 outline-none focus:border-brand font-mono"
          />
        </div>
      </div>

      {/* Row 3: Category & Brand */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block font-bold text-slate-700 mb-1.5">Category *</label>
          <select
            name="categoryId"
            required
            className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 outline-none focus:border-brand cursor-pointer"
          >
            <option value="">Select Category</option>
            {availableCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block font-bold text-slate-700 mb-1.5">Brand (Optional)</label>
          <select
            name="brandId"
            className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 outline-none focus:border-brand cursor-pointer"
          >
            <option value="">Select Brand</option>
            {brands.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Row 4: Pricing */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div>
          <label className="block font-bold text-slate-700 mb-1.5">Selling Price (BDT) *</label>
          <input
            type="number"
            step="0.01"
            name="sellingPrice"
            required
            placeholder="2500"
            className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 outline-none focus:border-brand font-bold text-slate-900"
          />
        </div>

        <div>
          <label className="block font-bold text-slate-700 mb-1.5">Regular / Compare Price</label>
          <input
            type="number"
            step="0.01"
            name="compareAtPrice"
            placeholder="2800"
            className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 outline-none focus:border-brand"
          />
        </div>

        <div>
          <label className="block font-bold text-slate-700 mb-1.5">Cost Price (Confidential)</label>
          <input
            type="number"
            step="0.01"
            name="costPrice"
            placeholder="2100"
            className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 outline-none focus:border-brand"
          />
        </div>
      </div>

      {/* Row 5: Stock, Threshold & Warranty */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div>
          <label className="block font-bold text-slate-700 mb-1.5">Initial Stock Quantity *</label>
          <input
            type="number"
            name="stock"
            required
            defaultValue="10"
            min="0"
            className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 outline-none focus:border-brand font-bold text-slate-900"
          />
        </div>

        <div>
          <label className="block font-bold text-slate-700 mb-1.5">Low Stock Threshold</label>
          <input
            type="number"
            name="lowStockThreshold"
            defaultValue="3"
            min="0"
            className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 outline-none focus:border-brand"
          />
        </div>

        <div>
          <label className="block font-bold text-slate-700 mb-1.5">Warranty Information</label>
          <input
            type="text"
            name="warrantyInfo"
            placeholder="e.g. 1 Year Official Brand Warranty"
            className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 outline-none focus:border-brand"
          />
        </div>
      </div>

      {/* Row 6: Multi-Image Upload & Management */}
      <div className="p-4 sm:p-5 rounded-2xl border border-slate-200 bg-white">
        <ProductImagesManager
          productName={name || 'New Product'}
          onUploadingChange={setIsImageUploading}
        />
      </div>

      {/* Row 7: Description */}
      <div>
        <label className="block font-bold text-slate-700 mb-1.5">Product Detailed Description *</label>
        <textarea
          name="description"
          required
          rows={5}
          placeholder="Write key features, technical specifications, and accurate product details..."
          className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3.5 outline-none focus:border-brand leading-relaxed"
        />
      </div>

      {/* Row 8: Toggles */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 p-4 bg-slate-50 rounded-2xl border border-slate-200">
        <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-800">
          <input type="checkbox" name="isActive" defaultChecked className="w-4 h-4 text-brand rounded" />
          <span>Active in Catalog</span>
        </label>

        <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-800">
          <input type="checkbox" name="isFeatured" className="w-4 h-4 text-brand rounded" />
          <span>Featured Product</span>
        </label>

        <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-800">
          <input type="checkbox" name="isNewArrival" className="w-4 h-4 text-brand rounded" />
          <span>New Arrival</span>
        </label>

        <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-800">
          <input type="checkbox" name="isBestSeller" className="w-4 h-4 text-brand rounded" />
          <span>Best Seller</span>
        </label>
      </div>

      <button
        type="submit"
        disabled={loading || isImageUploading}
        className="w-full bg-brand hover:bg-brand-700 text-white font-bold py-3.5 px-6 rounded-xl transition shadow flex items-center justify-center gap-2 disabled:opacity-50"
      >
        {loading ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Checking &amp; Saving Product...</span>
          </>
        ) : isImageUploading ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Waiting for Image Upload...</span>
          </>
        ) : (
          <span>Save Product to Catalog</span>
        )}
      </button>
    </form>
  );
}
export { NewProductForm };
