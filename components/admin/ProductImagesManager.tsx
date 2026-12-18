'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import {
  Star,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Check,
  X,
  Link2,
  Plus,
  AlertCircle,
  ImageIcon,
} from 'lucide-react';

export interface EditableProductImage {
  id?: string;
  clientKey: string;
  url: string;
  altText?: string | null;
  isPrimary: boolean;
  sortOrder: number;
}

interface ProductImagesManagerProps {
  initialImages?: Array<{
    id?: string;
    url: string;
    altText?: string | null;
    isPrimary?: boolean;
    sortOrder?: number;
  }>;
  productName?: string;
  onUploadingChange?: (uploading: boolean) => void;
}

const MAX_IMAGES = 3;

function normalizeEditableImages(list: EditableProductImage[]): EditableProductImage[] {
  if (list.length === 0) return [];
  const hasPrimary = list.some((img) => img.isPrimary);
  let assignedPrimary = false;

  return list.slice(0, MAX_IMAGES).map((img, index) => {
    let isPrimary = false;
    if (!assignedPrimary && (img.isPrimary || (!hasPrimary && index === 0))) {
      isPrimary = true;
      assignedPrimary = true;
    }
    return {
      ...img,
      isPrimary,
      sortOrder: index,
    };
  });
}

function makeClientKey(): string {
  return `img_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function isValidImageUrl(url: string): boolean {
  return /^https?:\/\/.+/i.test(url) || /^\/[a-zA-Z0-9._\-\/]+$/.test(url);
}

export default function ProductImagesManager({
  initialImages = [],
  productName = 'Product image',
}: ProductImagesManagerProps) {
  const [images, setImages] = useState<EditableProductImage[]>(() => {
    const sorted = [...initialImages]
      .filter((img) => img && typeof img.url === 'string' && img.url.trim().length > 0)
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
      .map((img, idx) => ({
        id: img.id,
        clientKey: img.id || `init_${idx}_${Math.random().toString(36).slice(2, 7)}`,
        url: img.url.trim(),
        altText: img.altText || null,
        isPrimary: Boolean(img.isPrimary),
        sortOrder: idx,
      }));
    return normalizeEditableImages(sorted);
  });

  const [urlInput, setUrlInput] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [brokenUrls, setBrokenUrls] = useState<Record<string, boolean>>({});
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editingUrl, setEditingUrl] = useState('');

  const isAtLimit = images.length >= MAX_IMAGES;

  const handleAddByUrl = () => {
    const trimmed = urlInput.trim();
    if (!trimmed) return;
    setErrorMessage(null);

    if (images.length >= MAX_IMAGES) {
      setErrorMessage(`Maximum of ${MAX_IMAGES} images allowed per product.`);
      return;
    }

    if (!isValidImageUrl(trimmed)) {
      setErrorMessage('Please enter a valid http(s):// image URL or /path.');
      return;
    }

    if (images.some((img) => img.url === trimmed)) {
      setErrorMessage('This image URL is already added to the product.');
      return;
    }

    setImages((prev) =>
      normalizeEditableImages([
        ...prev,
        {
          clientKey: makeClientKey(),
          url: trimmed,
          altText: productName || null,
          isPrimary: prev.length === 0,
          sortOrder: prev.length,
        },
      ])
    );
    setUrlInput('');
  };

  const handleStartEdit = (img: EditableProductImage) => {
    setErrorMessage(null);
    setEditingKey(img.clientKey);
    setEditingUrl(img.url);
  };

  const handleSaveEdit = (clientKey: string) => {
    const trimmed = editingUrl.trim();
    if (!trimmed) {
      setErrorMessage('Image URL cannot be empty.');
      return;
    }
    if (!isValidImageUrl(trimmed)) {
      setErrorMessage('Please enter a valid http(s):// image URL or /path.');
      return;
    }
    if (images.some((img) => img.clientKey !== clientKey && img.url === trimmed)) {
      setErrorMessage('This image URL is already added to the product.');
      return;
    }

    setImages((prev) =>
      normalizeEditableImages(
        prev.map((img) =>
          img.clientKey === clientKey
            ? { ...img, url: trimmed, altText: img.altText || productName || null }
            : img
        )
      )
    );
    setBrokenUrls((prev) => {
      const copy = { ...prev };
      delete copy[trimmed];
      return copy;
    });
    setEditingKey(null);
    setEditingUrl('');
    setErrorMessage(null);
  };

  const handleRemove = (clientKey: string) => {
    if (editingKey === clientKey) {
      setEditingKey(null);
      setEditingUrl('');
    }
    setErrorMessage(null);
    setImages((prev) => normalizeEditableImages(prev.filter((img) => img.clientKey !== clientKey)));
  };

  const handleSetPrimary = (clientKey: string) => {
    setImages((prev) =>
      normalizeEditableImages(
        prev.map((img) => ({
          ...img,
          isPrimary: img.clientKey === clientKey,
        }))
      )
    );
  };

  const handleMove = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= images.length) return;
    setImages((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(targetIndex, 0, moved);
      return normalizeEditableImages(next);
    });
  };

  const handleDropCard = (targetIndex: number) => {
    if (dragIndex === null || dragIndex === targetIndex) {
      setDragIndex(null);
      return;
    }
    setImages((prev) => {
      const next = [...prev];
      const [moved] = next.splice(dragIndex, 1);
      next.splice(targetIndex, 0, moved);
      return normalizeEditableImages(next);
    });
    setDragIndex(null);
  };

  const primaryImage = images.find((img) => img.isPrimary) || images[0];
  const serializedImages = JSON.stringify(
    images.map((img, idx) => ({
      id: img.id,
      url: img.url,
      altText: img.altText || undefined,
      isPrimary: img.isPrimary,
      sortOrder: idx,
    }))
  );

  return (
    <div className="space-y-4">
      <div>
        <label className="block font-bold text-slate-700">
          Product Images ({images.length}/{MAX_IMAGES})
        </label>
        <p className="text-[11px] text-slate-500">
          Add up to {MAX_IMAGES} product images by direct URL. Choose a primary image for product cards &amp; search, and reorder thumbnails.
        </p>
      </div>

      {/* Hidden inputs submitted with form */}
      <input type="hidden" name="imagesJson" value={serializedImages} />
      <input type="hidden" name="imageUrl" value={primaryImage?.url || ''} />

      {/* Add Image by Direct URL */}
      <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2">
        <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
          <Link2 className="w-3.5 h-3.5 text-brand" />
          <span>Add Image by Direct URL</span>
        </span>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <input
            type="url"
            value={urlInput}
            disabled={isAtLimit}
            onChange={(e) => setUrlInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddByUrl();
              }
            }}
            placeholder={
              isAtLimit
                ? `Maximum ${MAX_IMAGES} images reached — remove or replace an existing image`
                : 'https://example.com/product-image.webp'
            }
            className="flex-1 min-w-0 bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs outline-none focus:border-brand disabled:bg-slate-100 disabled:text-slate-400"
          />
          <button
            type="button"
            disabled={isAtLimit || !urlInput.trim()}
            onClick={handleAddByUrl}
            className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center justify-center gap-1.5 shrink-0 transition disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Image</span>
          </button>
        </div>
      </div>

      {/* Validation Error */}
      {errorMessage && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Image Preview & Management Grid (Up to 3) */}
      {images.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {images.map((img, idx) => {
            const isBroken = Boolean(brokenUrls[img.url]);
            const isEditing = editingKey === img.clientKey;

            return (
              <div
                key={img.clientKey}
                draggable={!isEditing}
                onDragStart={() => setDragIndex(idx)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => handleDropCard(idx)}
                className={`group relative rounded-2xl border bg-white p-3 flex flex-col justify-between gap-2.5 transition shadow-2xs ${
                  img.isPrimary
                    ? 'border-brand ring-2 ring-brand/15'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                {/* Top Badges */}
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] font-mono font-bold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                    Image #{idx + 1}
                  </span>
                  {img.isPrimary ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300 px-2 py-0.5 rounded-full">
                      <Star className="w-2.5 h-2.5 fill-amber-500 text-amber-500" />
                      <span>Primary</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleSetPrimary(img.clientKey)}
                      className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-600 hover:text-brand bg-slate-100 hover:bg-blue-50 px-2 py-0.5 rounded-full transition"
                      title="Set as primary featured image"
                    >
                      <Star className="w-2.5 h-2.5" />
                      <span>Set Primary</span>
                    </button>
                  )}
                </div>

                {/* Preview Thumbnail */}
                <div className="relative aspect-square w-full rounded-xl bg-slate-50 border border-slate-100 overflow-hidden flex items-center justify-center">
                  {!isBroken ? (
                    <Image
                      src={img.url}
                      alt={img.altText || productName}
                      fill
                      sizes="220px"
                      unoptimized
                      className="object-contain p-2"
                      onError={() =>
                        setBrokenUrls((prev) => ({
                          ...prev,
                          [img.url]: true,
                        }))
                      }
                    />
                  ) : (
                    <div className="text-center p-2 text-[10px] text-slate-400 space-y-1">
                      <ImageIcon className="w-5 h-5 mx-auto text-slate-300" />
                      <span className="block">Preview unavailable</span>
                    </div>
                  )}
                </div>

                {/* Inline URL Edit or URL Display */}
                {isEditing ? (
                  <div className="flex items-center gap-1">
                    <input
                      type="url"
                      value={editingUrl}
                      onChange={(e) => setEditingUrl(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleSaveEdit(img.clientKey);
                        } else if (e.key === 'Escape') {
                          setEditingKey(null);
                          setEditingUrl('');
                        }
                      }}
                      className="flex-1 min-w-0 bg-slate-50 border border-brand rounded-lg px-2 py-1 text-[11px] outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => handleSaveEdit(img.clientKey)}
                      title="Save URL"
                      className="p-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
                    >
                      <Check className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingKey(null);
                        setEditingUrl('');
                      }}
                      title="Cancel"
                      className="p-1.5 rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ) : (
                  <p className="text-[10px] text-slate-400 truncate font-mono" title={img.url}>
                    {img.url}
                  </p>
                )}

                {/* Controls: Reorder, Edit URL, Remove */}
                <div className="flex items-center justify-between gap-1 pt-1 border-t border-slate-100">
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMove(idx, -1)}
                      title="Move earlier"
                      aria-label="Move image earlier"
                      className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-30 disabled:pointer-events-none transition"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === images.length - 1}
                      onClick={() => handleMove(idx, 1)}
                      title="Move later"
                      aria-label="Move image later"
                      className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-30 disabled:pointer-events-none transition"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleStartEdit(img)}
                      title="Replace image URL"
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-semibold text-slate-600 hover:text-brand hover:bg-blue-50 transition"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Replace</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleRemove(img.clientKey)}
                      title="Remove image"
                      aria-label="Remove image"
                      className="p-1.5 rounded-lg text-rose-500 hover:text-rose-700 hover:bg-rose-50 transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-slate-50/50 py-5 px-4 text-center text-xs text-slate-400">
          No product images added yet. Paste up to {MAX_IMAGES} direct image URLs above.
        </div>
      )}
    </div>
  );
}
