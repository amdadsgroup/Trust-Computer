import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { createAdminClient } from '@/lib/supabase/admin';
import { SUPABASE_BUCKET_NAME } from '@/lib/supabase/config';
import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

const ALLOWED_MIME_TYPES = Object.keys(MIME_TO_EXT);
const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB

let verifiedBucketName: string | null = null;

function sanitizeFolder(raw: string | null): string {
  const cleaned = (raw || 'products').trim().toLowerCase();
  return /^[a-z0-9_-]{1,40}$/.test(cleaned) ? cleaned : 'products';
}

export async function POST(req: NextRequest) {
  try {
    // 1. Authorize admin
    await requireAuth();

    // 2. Parse form data
    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    const folder = sanitizeFolder(formData.get('folder') as string | null);

    if (!file) {
      return NextResponse.json({ error: 'No file provided.' }, { status: 400 });
    }

    if (file.size <= 0) {
      return NextResponse.json({ error: 'Uploaded image file is empty.' }, { status: 400 });
    }

    if (!ALLOWED_MIME_TYPES.includes(file.type)) {
      return NextResponse.json(
        { error: 'Invalid file format. Only JPEG, PNG, WEBP, and GIF images are allowed.' },
        { status: 400 }
      );
    }

    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: 'File size exceeds the maximum limit of 5MB.' },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);
    const fileExt = MIME_TO_EXT[file.type] || '.jpg';
    const uniqueId = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${fileExt}`;
    const storagePath = `${folder}/${uniqueId}`;

    // 3. Upload to Supabase Storage when configured
    const supabaseAdmin = createAdminClient();
    let supabaseFailureReason: string | null = null;

    if (supabaseAdmin) {
      try {
        if (verifiedBucketName !== SUPABASE_BUCKET_NAME) {
          const { data: buckets } = await supabaseAdmin.storage.listBuckets();
          const bucketExists = buckets?.some((b) => b.name === SUPABASE_BUCKET_NAME);
          if (!bucketExists) {
            await supabaseAdmin.storage.createBucket(SUPABASE_BUCKET_NAME, {
              public: true,
              fileSizeLimit: MAX_FILE_SIZE,
            });
          }
          verifiedBucketName = SUPABASE_BUCKET_NAME;
        }

        let { error: uploadError } = await supabaseAdmin.storage
          .from(SUPABASE_BUCKET_NAME)
          .upload(storagePath, bytes, {
            contentType: file.type,
            cacheControl: '31536000',
            upsert: false,
          });

        // If bucket was missing despite cache, create once and retry
        if (uploadError && /bucket.*not.*found/i.test(uploadError.message || '')) {
          await supabaseAdmin.storage.createBucket(SUPABASE_BUCKET_NAME, {
            public: true,
            fileSizeLimit: MAX_FILE_SIZE,
          });
          const retry = await supabaseAdmin.storage
            .from(SUPABASE_BUCKET_NAME)
            .upload(storagePath, bytes, {
              contentType: file.type,
              cacheControl: '31536000',
              upsert: false,
            });
          uploadError = retry.error;
        }

        if (!uploadError) {
          const { data: publicUrlData } = supabaseAdmin.storage
            .from(SUPABASE_BUCKET_NAME)
            .getPublicUrl(storagePath);

          return NextResponse.json({
            success: true,
            url: publicUrlData.publicUrl,
            storageProvider: 'SUPABASE',
          });
        }

        supabaseFailureReason = uploadError.message;
        console.warn('Supabase upload failed, attempting local storage fallback:', uploadError);
      } catch (storageError: any) {
        supabaseFailureReason = storageError?.message || 'Supabase storage exception';
        console.warn('Supabase storage exception, attempting local fallback:', storageError);
      }
    }

    // 4. Fallback to local storage in public/uploads/ (Node.js local development)
    try {
      const uploadDir = path.join(process.cwd(), 'public', 'uploads', folder);
      await fs.mkdir(uploadDir, { recursive: true });
      const localFilePath = path.join(uploadDir, uniqueId);
      await fs.writeFile(localFilePath, Buffer.from(bytes));

      return NextResponse.json({
        success: true,
        url: `/uploads/${folder}/${uniqueId}`,
        storageProvider: 'LOCAL',
      });
    } catch (fsError: any) {
      return NextResponse.json(
        {
          error: supabaseFailureReason
            ? `Image upload failed: ${supabaseFailureReason}`
            : 'Image storage is unavailable in this environment.',
        },
        { status: 500 }
      );
    }
  } catch (error: any) {
    console.error('File upload error:', error);
    const isAuthError = String(error?.message || '').includes('UNAUTHORIZED');
    return NextResponse.json(
      { error: error.message || 'File upload failed.' },
      { status: isAuthError ? 401 : 500 }
    );
  }
}
