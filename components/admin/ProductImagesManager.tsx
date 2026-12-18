'use client';

import React, { useRef, useState } from 'react';
import Image from 'next/image';
import {
  Upload,
  Star,
  Trash2,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Link2,
  Plus,
  Loader2,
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

const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif'];
const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB
const MAX_IMAGES = 12;

function normalizeEditableImages(list: EditableProductImage[]): EditableProductImage[] {
  if (list.length === 0) return [];
  const hasPrimary = list.some((img) => img.isPrimary);
  let assignedPrimary = false;

  return list.map((img, index) => {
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

export default function ProductImagesManager({
  initialImages = [],
  productName = 'Product image',
  onUploadingChange,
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
  const [uploadingCount, setUploadingCount] = useState(0);
  const [replacingKey, setReplacingKey] = useState<string | null>(null);
  const [uploadErrors, setUploadErrors] = useState<string[]>([]);
  const [brokenUrls, setBrokenUrls] = useState<Record<string, boolean>>({});
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [isDropActive, setIsDropActive] = useState(false);

  const multiFileInputRef = useRef<HTMLInputElement>(null);
  const replaceFileInputRef = useRef<HTMLInputElement>(null);
  const replaceTargetKeyRef = useRef<string | null>(null);

  const updateUploadingDelta = (delta: number) => {
    setUploadingCount((prev) => {
      const next = Math.max(0, prev + delta);
      onUploadingChange?.(next > 0);
      return next;
    });
  };

  const validateClientFile = (file: File): string | null => {
    if (!ALLOWED_MIME_TYPES.includes(file.type)) {
      return `"${file.name}": Invalid format. Allowed formats: JPG, PNG, WEBP, GIF.`;
    }
    if (file.size <= 0) {
      return `"${file.name}": File is empty.`;
    }
    if (file.size > MAX_FILE_SIZE) {
      const mb = (file.size / (1024 * 1024)).toFixed(1);
      return `"${file.name}" (${mb}MB) exceeds the 5MB maximum file size.`;
    }
    return null;
  };

  const uploadSingleFile = async (file: File): Promise<{ url?: string; error?: string }> => {
    const validationErr = validateClientFile(file);
    if (validationErr) return { error: validationErr };

    const fd = new FormData();
    fd.append('file', file);
    fd.append('folder', 'products');

    try {
      const res = await fetch('/api/admin/upload', {
        method: 'POST',
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.url) {
        return { error: `"${file.name}": ${data?.error || 'Upload failed.'}` };
      }
      return { url: data.url };
    } catch {
      return { error: `"${file.name}": Network error while uploading.` };
    }
  };

  const handleFilesSelected = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    setUploadErrors([]);

    const remainingSlots = MAX_IMAGES - images.length;
    if (remainingSlots <= 0) {
      setUploadErrors([`Maximum of ${MAX_IMAGES} images allowed per product.`]);
      return;
    }

    const filesToProcess = files.slice(0, remainingSlots);
    const errors: string[] = [];
    if (files.length > remainingSlots) {
      errors.push(`Only ${remainingSlots} more image(s) could be added (limit: ${MAX_IMAGES}).`);
    }

    updateUploadingDelta(filesToProcess.length);

    const results = await Promise.all(
      filesToProcess.map(async (file) => {
        const res = await uploadSingleFile(file);
        updateUploadingDelta(-1);
        return res;
      })
    );

    const uploadedUrls: string[] = [];
    for (const r of results) {
      if (r.url) {
        uploadedUrls.push(r.url);
      } else if (r.error) {
        errors.push(r.error);
      }
    }

    if (uploadedUrls.length > 0) {
      setImages((prev) => {
        const existingUrls = new Set(prev.map((img) => img.url));
        const additions: EditableProductImage[] = [];
        for (const url of uploadedUrls) {
          if (!existingUrls.has(url)) {
            existingUrls.add(url);
            additions.push({
              clientKey: makeClientKey(),
              url,
              altText: productName || null,
              isPrimary: false,
              sortOrder: prev.length + additions.length,
            });
          }
        }
        return normalizeEditableImages([...prev, ...additions]);
      });
    }

    if (errors.length > 0) {
      setUploadErrors(errors);
    }
  };

  const handleReplaceTrigger = (clientKey: string) => {
    replaceTargetKeyRef.current = clientKey;
    if (replaceFileInputRef.current) {
      replaceFileInputRef.current.value = '';
      replaceFileInputRef.current.click();
    }
  };

  const handleReplaceFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetKey = replaceTargetKeyRef.current;
    if (!file || !targetKey) return;

    setUploadErrors([]);
    setReplacingKey(targetKey);
    updateUploadingDelta(1);

    const res = await uploadSingleFile(file);
    updateUploadingDelta(-1);
    setReplacingKey(null);

    if (res.error) {
      setUploadErrors([res.error]);
      return;
    }

    if (res.url) {
      setImages((prev) => {
        if (prev.some((img) => img.clientKey !== targetKey && img.url === res.url)) {
          setUploadErrors(['This image is already added to the gallery.']);
          return prev;
        }
        return normalizeEditableImages(
          prev.map((img) =>
            img.clientKey === targetKey
              ? { ...img, url: res.url!, altText: img.altText || productName || null }
              : img
          )
        );
      });
      setBrokenUrls((prev) => {
        const copy = { ...prev };
        delete copy[res.url!];
        return copy;
      });
    }
  };

  const handleAddByUrl = () => {
    const trimmed = urlInput.trim();
    if (!trimmed) return;
    setUploadErrors([]);

    if (images.length >= MAX_IMAGES) {
      setUploadErrors([`Maximum of ${MAX_IMAGES} images allowed per product.`]);
      return;
    }

    const isValidUrl =
      /^https?:\/\/.+/i.test(trimmed) || /^\/[a-zA-Z0-9._\-\/]+$/.test(trimmed);
    if (!isValidUrl) {
      setUploadErrors(['Please enter a valid http(s):// image URL or /path.']);
      return;
    }

    if (images.some((img) => img.url === trimmed)) {
      setUploadErrors(['This image URL is already in the product gallery.']);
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

  const handleRemove = (clientKey: string) => {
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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
        <div>
          <label className="block font-bold text-slate-700">
            Product Images ({images.length}/{MAX_IMAGES})
          </label>
          <p className="text-[11px] text-slate-500">
            Upload multiple images (JPG, PNG, WEBP, GIF up to 5MB each). Select a primary image for cards &amp; search, and reorder thumbnails.
          </p>
        </div>
        {uploadingCount > 0 && (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand bg-blue-50 border border-blue-200 px-3 py-1 rounded-full">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>Uploading {uploadingCount} file{uploadingCount > 1 ? 's' : ''}...</span>
          </span>
        )}
      </div>

      {/* Hidden inputs submitted with form */}
      <input type="hidden" name="imagesJson" value={serializedImages} />
      <input type="hidden" name="imageUrl" value={primaryImage?.url || ''} />

      {/* Hidden single-file picker for Replace action */}
      <input
        ref={replaceFileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        onChange={handleReplaceFileChange}
        className="hidden"
      />

      {/* Upload Dropzone + External URL Adder */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDropActive(true);
          }}
          onDragLeave={() => setIsDropActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDropActive(false);
            if (e.dataTransfer.files?.length) {
              handleFilesSelected(e.dataTransfer.files);
            }
          }}
          onClick={() => multiFileInputRef.current?.click()}
          className={`lg:col-span-7 border-2 border-dashed rounded-2xl p-4 text-center cursor-pointer transition flex flex-col items-center justify-center gap-1.5 ${
            isDropActive
              ? 'border-brand bg-blue-50/70'
              : 'border-slate-300 bg-slate-50/70 hover:border-brand hover:bg-slate-50'
          }`}
        >
          <input
            ref={multiFileInputRef}
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp,image/gif"
            onChange={(e) => {
              if (e.target.files) {
                handleFilesSelected(e.target.files);
                e.target.value = '';
              }
            }}
            className="hidden"
          />
          <div className="w-9 h-9 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-brand shadow-2xs">
            <Upload className="w-4 h-4" />
          </div>
          <div className="text-xs font-bold text-slate-800">
            Click to Upload Images or Drag &amp; Drop
          </div>
          <div className="text-[11px] text-slate-500">
            Supports multiple selection &bull; JPEG, PNG, WEBP, GIF &bull; Max 5MB per file
          </div>
        </div>

        <div className="lg:col-span-5 bg-slate-50 border border-slate-200 rounded-2xl p-3.5 flex flex-col justify-center gap-2">
          <span className="text-[11px] font-bold text-slate-600 flex items-center gap-1.5">
            <Link2 className="w-3.5 h-3.5 text-slate-400" />
            <span>Or Add Image by Direct URL</span>
          </span>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddByUrl();
                }
              }}
              placeholder="https://example.com/product.webp"
              className="flex-1 min-w-0 bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs outline-none focus:border-brand"
            />
            <button
              type="button"
              onClick={handleAddByUrl}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs flex items-center gap-1 shrink-0 transition"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add</span>
            </button>
          </div>
        </div>
      </div>

      {/* Validation / Upload Errors */}
      {uploadErrors.length > 0 && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs space-y-1">
          {uploadErrors.map((err, i) => (
            <div key={i} className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{err}</span>
            </div>
          ))}
        </div>
      )}

      {/* Image Preview & Management Grid */}
      {images.length > 0 ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
          {images.map((img, idx) => {
            const isBroken = Boolean(brokenUrls[img.url]);
            const isReplacing = replacingKey === img.clientKey;

            return (
              <div
                key={img.clientKey}
                draggable
                onDragStart={() => setDragIndex(idx)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => handleDropCard(idx)}
                className={`group relative rounded-2xl border bg-white p-2.5 flex flex-col justify-between gap-2 transition shadow-2xs ${
                  img.isPrimary
                    ? 'border-brand ring-2 ring-brand/15'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                {/* Top Badges */}
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] font-mono font-bold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                    #{idx + 1}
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
                  {isReplacing ? (
                    <Loader2 className="w-6 h-6 text-brand animate-spin" />
                  ) : !isBroken ? (
                    <Image
                      src={img.url}
                      alt={img.altText || productName}
                      fill
                      sizes="180px"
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

                {/* Controls: Reorder, Replace, Remove */}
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
                      disabled={isReplacing}
                      onClick={() => handleReplaceTrigger(img.clientKey)}
                      title="Replace this image"
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-semibold text-slate-600 hover:text-brand hover:bg-blue-50 transition"
                    >
                      <RefreshCw className="w-3 h-3" />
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
          No product images added yet. Upload one or more images above.
        </div>
      )}
    </div>
  );
}
