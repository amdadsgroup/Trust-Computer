import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { productCreateSchema } from '@/lib/validations';
import {
  evaluateDuplicateMatches,
  type DuplicateCandidateRecord,
} from '@/lib/products/duplicate-detection';

const {
  mockRevalidatePath,
  mockRevalidateTag,
  mockTx,
  mockPrisma,
  mockRequireAuth,
  mockUpload,
  mockListBuckets,
  mockCreateBucket,
  mockGetPublicUrl,
} = vi.hoisted(() => {
  const tx = {
    product: {
      create: vi.fn(),
      update: vi.fn(),
    },
    productImage: {
      deleteMany: vi.fn(),
      update: vi.fn(),
      create: vi.fn(),
      createMany: vi.fn(),
    },
    inventoryMovement: {
      create: vi.fn(),
    },
  };

  return {
    mockRevalidatePath: vi.fn(),
    mockRevalidateTag: vi.fn(),
    mockTx: tx,
    mockPrisma: {
      product: {
        findMany: vi.fn(),
        findFirst: vi.fn(),
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      category: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
      },
      brand: {
        findUnique: vi.fn(),
      },
      user: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
      },
      adminAuditLog: {
        create: vi.fn(),
      },
      $transaction: vi.fn(async (cb: any) => cb(tx)),
    },
    mockRequireAuth: vi.fn(),
    mockUpload: vi.fn(),
    mockListBuckets: vi.fn(),
    mockCreateBucket: vi.fn(),
    mockGetPublicUrl: vi.fn(),
  };
});

vi.mock('next/cache', () => ({
  revalidatePath: (...args: any[]) => mockRevalidatePath(...args),
  revalidateTag: (...args: any[]) => mockRevalidateTag(...args),
}));

vi.mock('next/headers', () => ({
  cookies: () => ({
    get: () => undefined,
    set: vi.fn(),
    delete: vi.fn(),
  }),
}));

vi.mock('@/lib/db', () => ({
  default: mockPrisma,
  prisma: mockPrisma,
}));

vi.mock('@/lib/auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/auth')>();
  return {
    ...actual,
    requireAuth: (...args: any[]) => mockRequireAuth(...args),
    getValidAdminUserId: async () => 'admin-uuid-1',
    recordAuditLog: vi.fn(),
  };
});

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    storage: {
      listBuckets: (...args: any[]) => mockListBuckets(...args),
      createBucket: (...args: any[]) => mockCreateBucket(...args),
      from: () => ({
        upload: (...args: any[]) => mockUpload(...args),
        getPublicUrl: (...args: any[]) => mockGetPublicUrl(...args),
      }),
    },
  }),
}));

function makeFormData(fields: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) {
    fd.set(k, v);
  }
  return fd;
}

describe('Product Management Upgrades: Optional Barcode, Duplicate Detection & Multi-Image Upload', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireAuth.mockResolvedValue({
      userId: 'admin-uuid-1',
      email: 'trustcomputermb@gmail.com',
      name: 'Shiblu Ahmed',
      role: 'OWNER',
    });
    mockPrisma.category.findUnique.mockResolvedValue({ id: 'cat-1' });
    mockPrisma.brand.findUnique.mockResolvedValue({ id: 'brand-1' });
    mockPrisma.product.findMany.mockResolvedValue([]);
    mockPrisma.product.findFirst.mockResolvedValue(null);
    mockPrisma.product.findUnique.mockResolvedValue(null);
  });

  describe('1. Optional Product Barcode', () => {
    it('validates product creation without barcode (omitted, empty string, whitespace, or null)', () => {
      const base = {
        name: 'TP-Link TL-SF1008D 8-Port Switch',
        slug: 'tp-link-tl-sf1008d-8-port-switch',
        sku: 'TL-SF1008D',
        description: '8-Port 10/100Mbps Desktop Network Switch with plug and play.',
        sellingPrice: 950,
        stock: 15,
        categoryId: 'cat-net',
      };

      const omitted = productCreateSchema.safeParse(base);
      expect(omitted.success).toBe(true);

      const emptyStr = productCreateSchema.safeParse({ ...base, barcode: '' });
      expect(emptyStr.success).toBe(true);
      if (emptyStr.success) expect(emptyStr.data.barcode).toBeNull();

      const spaces = productCreateSchema.safeParse({ ...base, barcode: '   ' });
      expect(spaces.success).toBe(true);
      if (spaces.success) expect(spaces.data.barcode).toBeNull();

      const withBarcode = productCreateSchema.safeParse({
        ...base,
        barcode: ' 6935364020262 ',
      });
      expect(withBarcode.success).toBe(true);
      if (withBarcode.success) expect(withBarcode.data.barcode).toBe('6935364020262');
    });

    it('validates and creates/updates products without SKU (omitted or blank SKU auto-generates TC-XXXXXX)', async () => {
      const noSkuBase = {
        name: 'A4Tech KRS-85 USB Keyboard',
        slug: 'a4tech-krs-85-usb-keyboard',
        description: 'Comfort key structure wired USB keyboard for home and office.',
        sellingPrice: 750,
        stock: 18,
        categoryId: 'cat-acc',
      };

      expect(productCreateSchema.safeParse(noSkuBase).success).toBe(true);
      const blankSku = productCreateSchema.safeParse({ ...noSkuBase, sku: '   ', barcode: '' });
      expect(blankSku.success).toBe(true);
      if (blankSku.success) {
        expect(blankSku.data.sku).toBeNull();
        expect(blankSku.data.barcode).toBeNull();
      }

      const { createProductAction, updateProductAction } = await import(
        '@/app/admin/(dashboard)/products/actions'
      );

      mockTx.product.create.mockImplementationOnce(async ({ data }: any) => ({
        id: 'prod-auto-sku',
        name: data.name,
        sku: data.sku,
      }));

      const createRes: any = await createProductAction(
        makeFormData({
          name: 'A4Tech KRS-85 USB Keyboard',
          slug: 'a4tech-krs-85-usb-keyboard',
          sku: '',
          barcode: '',
          categoryId: 'cat-1',
          sellingPrice: '750',
          stock: '18',
          description: 'Comfort key structure wired USB keyboard for home and office.',
          isActive: 'on',
        })
      );

      expect(createRes.success).toBe(true);
      const generatedSku = mockTx.product.create.mock.calls[0][0].data.sku;
      expect(generatedSku).toMatch(/^TC-[A-Z0-9]{6}$/);

      // Editing with blank SKU safely preserves existing SKU
      mockPrisma.product.findUnique.mockResolvedValueOnce({
        id: 'prod-auto-sku',
        sku: generatedSku,
        stock: 18,
        images: [],
      });

      const updateRes: any = await updateProductAction(
        'prod-auto-sku',
        makeFormData({
          name: 'A4Tech KRS-85 USB Keyboard',
          slug: 'a4tech-krs-85-usb-keyboard',
          sku: '',
          barcode: '',
          categoryId: 'cat-1',
          sellingPrice: '780',
          stock: '18',
          description: 'Comfort key structure wired USB keyboard for home and office.',
          isActive: 'on',
        })
      );

      expect(updateRes).toEqual({ success: true, productId: 'prod-auto-sku' });
      expect(mockTx.product.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ sku: generatedSku }),
        })
      );
    });

    it('creates product without barcode and creates product with barcode via server action', async () => {
      const { createProductAction } = await import('@/app/admin/(dashboard)/products/actions');

      mockTx.product.create.mockResolvedValueOnce({
        id: 'prod-no-barcode',
        name: 'Logitech B100 Optical Mouse',
        sku: 'LOGI-B100',
      });

      const resWithout = await createProductAction(
        makeFormData({
          name: 'Logitech B100 Optical Mouse',
          slug: 'logitech-b100-optical-mouse',
          sku: 'LOGI-B100',
          barcode: '',
          categoryId: 'cat-1',
          sellingPrice: '450',
          stock: '20',
          description: 'Reliable wired USB optical mouse for office and everyday computing.',
          isActive: 'on',
        })
      );

      expect(resWithout.success).toBe(true);
      expect(mockTx.product.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ barcode: null }),
        })
      );

      mockTx.product.create.mockResolvedValueOnce({
        id: 'prod-with-barcode',
        name: 'Logitech M170 Wireless Mouse',
        sku: 'LOGI-M170',
      });

      const resWith = await createProductAction(
        makeFormData({
          name: 'Logitech M170 Wireless Mouse',
          slug: 'logitech-m170-wireless-mouse',
          sku: 'LOGI-M170',
          barcode: '5099206065154',
          categoryId: 'cat-1',
          sellingPrice: '980',
          stock: '12',
          description: 'Compact 2.4GHz wireless mouse with 12-month battery life.',
          isActive: 'on',
        })
      );

      expect(resWith.success).toBe(true);
      expect(mockTx.product.create).toHaveBeenLastCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ barcode: '5099206065154' }),
        })
      );
    });
  });

  describe('2. Server-Side Duplicate Product Detection', () => {
    const existingCatalog: DuplicateCandidateRecord[] = [
      {
        id: 'exist-1',
        name: 'Dahua HAC-T1A21P-U-IL-A 2MP Smart Dual Light HDCVI Eyeball Camera',
        slug: 'dahua-hac-t1a21p-u-il-a-2mp-eyeball',
        sku: 'HAC-T1A21P-U-IL-A',
        barcode: '6923172540010',
        sellingPrice: 1450,
        stock: 10,
        brandId: 'brand-dahua',
        brand: { name: 'Dahua' },
        category: { name: 'CCTV & Security' },
      },
      {
        id: 'exist-2',
        name: 'Samsung 980 500GB PCIe 3.0 NVMe M.2 SSD',
        slug: 'samsung-980-500gb-nvme-ssd',
        sku: 'MZ-V8V500BW',
        barcode: '8806090545931',
        sellingPrice: 5800,
        stock: 6,
        brandId: 'brand-samsung',
        brand: { name: 'Samsung' },
        category: { name: 'Laptop & Computer' },
      },
      {
        id: 'exist-3',
        name: 'HP ProBook 440 G8 Core i5 11th Gen 8GB RAM 256GB SSD Laptop',
        slug: 'hp-probook-440-g8-i5-8gb-256gb',
        sku: 'HP-440G8-8-256',
        barcode: null,
        sellingPrice: 68000,
        stock: 3,
        brandId: 'brand-hp',
        brand: { name: 'HP' },
        category: { name: 'Laptop & Computer' },
      },
      {
        id: 'exist-4',
        name: 'TP-Link Archer C6 AC1200 Wireless MU-MIMO Gigabit Router',
        slug: 'tp-link-archer-c6-ac1200-router',
        sku: 'ARCHER-C6',
        barcode: null,
        sellingPrice: 3650,
        stock: 8,
        brandId: 'brand-tplink',
        brand: { name: 'TP-Link' },
        category: { name: 'Networking' },
      },
    ];

    it('detects true duplicates by SKU, barcode, model code, or reworded identical product title', () => {
      // 1. Exact SKU
      const bySku = evaluateDuplicateMatches(
        { name: 'Archer Router', sku: 'archer-c6', brandId: 'brand-tplink' },
        existingCatalog
      );
      expect(bySku).toHaveLength(1);
      expect(bySku[0].id).toBe('exist-4');
      expect(bySku[0].isExactSku).toBe(true);

      // 2. Exact Barcode
      const byBarcode = evaluateDuplicateMatches(
        { name: 'Samsung NVMe Drive', sku: 'NEW-SKU-999', barcode: '8806090545931' },
        existingCatalog
      );
      expect(byBarcode).toHaveLength(1);
      expect(byBarcode[0].id).toBe('exist-2');
      expect(byBarcode[0].matchReasons).toContain('Exact barcode match');

      // 3. Matching specific model code (HAC-T1A21P-U-IL-A) with different SKU
      const byModelCode = evaluateDuplicateMatches(
        {
          name: 'Dahua 2MP Smart Dual Light Eyeball Camera HAC-T1A21P-U-IL-A',
          sku: 'DH-CAM-001',
          brandId: 'brand-dahua',
        },
        existingCatalog
      );
      expect(byModelCode).toHaveLength(1);
      expect(byModelCode[0].id).toBe('exist-1');

      // 4. Reworded title for exact same model & specs
      const byTitle = evaluateDuplicateMatches(
        {
          name: 'TP-Link Archer C6 AC1200 Gigabit Wireless MU-MIMO Router',
          sku: 'TPL-C6-V4',
          brandId: 'brand-tplink',
        },
        existingCatalog
      );
      expect(byTitle).toHaveLength(1);
      expect(byTitle[0].id).toBe('exist-4');
    });

    it('does NOT falsely flag genuinely different models, capacities, resolutions, or tier variants', () => {
      // Different CCTV model & form factor (Bullet HAC-B1A21P vs Eyeball HAC-T1A21P)
      expect(
        evaluateDuplicateMatches(
          {
            name: 'Dahua HAC-B1A21P-U-IL-A 2MP Smart Dual Light HDCVI Bullet Camera',
            sku: 'HAC-B1A21P-U-IL-A',
            brandId: 'brand-dahua',
          },
          existingCatalog
        )
      ).toHaveLength(0);

      // Different storage capacity (1TB vs 500GB)
      expect(
        evaluateDuplicateMatches(
          {
            name: 'Samsung 980 1TB PCIe 3.0 NVMe M.2 SSD',
            sku: 'MZ-V8V1T0BW',
            brandId: 'brand-samsung',
          },
          existingCatalog
        )
      ).toHaveLength(0);

      // Different tier variant (980 PRO vs 980)
      expect(
        evaluateDuplicateMatches(
          {
            name: 'Samsung 980 PRO 500GB PCIe 4.0 NVMe M.2 SSD',
            sku: 'MZ-V8P500BW',
            brandId: 'brand-samsung',
          },
          existingCatalog
        )
      ).toHaveLength(0);

      // Different laptop RAM/SSD configuration (16GB / 512GB vs 8GB / 256GB)
      expect(
        evaluateDuplicateMatches(
          {
            name: 'HP ProBook 440 G8 Core i5 11th Gen 16GB RAM 512GB SSD Laptop',
            sku: 'HP-440G8-16-512',
            brandId: 'brand-hp',
          },
          existingCatalog
        )
      ).toHaveLength(0);

      // Different router model number (Archer C64 vs Archer C6)
      expect(
        evaluateDuplicateMatches(
          {
            name: 'TP-Link Archer C64 AC1200 Wireless MU-MIMO Gigabit Router',
            sku: 'ARCHER-C64',
            brandId: 'brand-tplink',
          },
          existingCatalog
        )
      ).toHaveLength(0);
    });

    it('warns before saving potential duplicate, allows continuing when confirmed, and blocks repeated submissions', async () => {
      const { createProductAction } = await import('@/app/admin/(dashboard)/products/actions');

      mockPrisma.product.findMany.mockResolvedValue([
        {
          id: 'existing-router-id',
          name: 'TP-Link Archer C6 AC1200 Gigabit Router',
          slug: 'tp-link-archer-c6-ac1200-gigabit-router',
          sku: 'ARCHER-C6',
          barcode: null,
          sellingPrice: 3650,
          stock: 5,
          isActive: true,
          brandId: 'brand-1',
          categoryId: 'cat-1',
          brand: { id: 'brand-1', name: 'TP-Link' },
          category: { id: 'cat-1', name: 'Networking' },
          images: [{ url: 'https://example.com/c6.jpg', isPrimary: true, sortOrder: 0 }],
        },
      ]);

      // First attempt (without confirmDuplicate) -> returns duplicateWarning without inserting
      const firstTry: any = await createProductAction(
        makeFormData({
          name: 'TP-Link Archer C6 AC1200 Gigabit Router',
          slug: 'tp-link-archer-c6-ac1200-gigabit-router',
          sku: 'ARCHER-C6-EU',
          categoryId: 'cat-1',
          brandId: 'brand-1',
          sellingPrice: '3700',
          stock: '4',
          description: 'EU version of TP-Link Archer C6 AC1200 Dual-Band Router.',
          isActive: 'on',
        })
      );

      expect(firstTry.duplicateWarning).toBe(true);
      expect(firstTry.hasExactSkuConflict).toBe(false);
      expect(firstTry.duplicates).toHaveLength(1);
      expect(firstTry.duplicates[0].id).toBe('existing-router-id');
      expect(mockTx.product.create).not.toHaveBeenCalled();

      // Second attempt (admin clicks "Continue Adding Product" -> confirmDuplicate = 'true')
      mockPrisma.product.findFirst.mockResolvedValueOnce({
        id: 'existing-router-id',
        sku: 'ARCHER-C6',
        slug: 'tp-link-archer-c6-ac1200-gigabit-router',
      });
      mockPrisma.product.findUnique.mockResolvedValueOnce(null);
      mockTx.product.create.mockResolvedValueOnce({
        id: 'new-router-eu-id',
        name: 'TP-Link Archer C6 AC1200 Gigabit Router',
        sku: 'ARCHER-C6-EU',
      });

      const idempKey = 'idem-key-router-eu-12345';
      const confirmedTry: any = await createProductAction(
        makeFormData({
          name: 'TP-Link Archer C6 AC1200 Gigabit Router',
          slug: 'tp-link-archer-c6-ac1200-gigabit-router',
          sku: 'ARCHER-C6-EU',
          categoryId: 'cat-1',
          brandId: 'brand-1',
          sellingPrice: '3700',
          stock: '4',
          description: 'EU version of TP-Link Archer C6 AC1200 Dual-Band Router.',
          isActive: 'on',
          confirmDuplicate: 'true',
          idempotencyKey: idempKey,
        })
      );

      expect(confirmedTry.success).toBe(true);
      expect(confirmedTry.productId).toBe('new-router-eu-id');
      expect(mockTx.product.create).toHaveBeenCalledTimes(1);
      // Auto-disambiguated slug when continuing with same base name
      expect(mockTx.product.create.mock.calls[0][0].data.slug).toBe(
        'tp-link-archer-c6-ac1200-gigabit-router-archer-c6-eu'
      );

      // Repeated submission with same idempotencyKey does NOT insert a second DB record
      const repeatedTry: any = await createProductAction(
        makeFormData({
          name: 'TP-Link Archer C6 AC1200 Gigabit Router',
          slug: 'tp-link-archer-c6-ac1200-gigabit-router',
          sku: 'ARCHER-C6-EU',
          categoryId: 'cat-1',
          brandId: 'brand-1',
          sellingPrice: '3700',
          stock: '4',
          description: 'EU version of TP-Link Archer C6 AC1200 Dual-Band Router.',
          isActive: 'on',
          confirmDuplicate: 'true',
          idempotencyKey: idempKey,
        })
      );

      expect(repeatedTry.success).toBe(true);
      expect(repeatedTry.deduplicated).toBe(true);
      expect(repeatedTry.productId).toBe('new-router-eu-id');
      expect(mockTx.product.create).toHaveBeenCalledTimes(1);
    });
  });

  describe('3. Multiple Product Image Upload, Reordering, Primary Selection & Replacement', () => {
    it('creates a product with multiple images and normalizes primary & sortOrder', async () => {
      const { createProductAction } = await import('@/app/admin/(dashboard)/products/actions');

      mockTx.product.create.mockResolvedValueOnce({
        id: 'multi-img-prod',
        name: 'Hikvision 4MP IP Camera',
        sku: 'DS-2CD1043G0-I',
      });

      const imagesPayload = [
        { url: 'https://example.com/front.webp', isPrimary: false, sortOrder: 0 },
        { url: 'https://example.com/side.webp', isPrimary: true, sortOrder: 1 },
        { url: 'https://example.com/box.webp', isPrimary: false, sortOrder: 2 },
        // Duplicate URL should be automatically deduplicated
        { url: 'https://example.com/front.webp', isPrimary: false, sortOrder: 3 },
      ];

      const res: any = await createProductAction(
        makeFormData({
          name: 'Hikvision 4MP IP Camera',
          slug: 'hikvision-4mp-ip-camera',
          sku: 'DS-2CD1043G0-I',
          categoryId: 'cat-1',
          sellingPrice: '4200',
          stock: '7',
          description: 'Hikvision 4MP IR Fixed Bullet Network IP Camera with PoE.',
          imagesJson: JSON.stringify(imagesPayload),
          isActive: 'on',
        })
      );

      expect(res.success).toBe(true);
      const createdImages = mockTx.product.create.mock.calls[0][0].data.images.create;
      expect(createdImages).toHaveLength(3);
      expect(createdImages[0]).toMatchObject({
        url: 'https://example.com/front.webp',
        isPrimary: false,
        sortOrder: 0,
      });
      expect(createdImages[1]).toMatchObject({
        url: 'https://example.com/side.webp',
        isPrimary: true,
        sortOrder: 1,
      });
      expect(createdImages[2]).toMatchObject({
        url: 'https://example.com/box.webp',
        isPrimary: false,
        sortOrder: 2,
      });
    });

    it('updates product images cleanly on edit (remove, reorder, replace, add, set primary)', async () => {
      const { updateProductAction } = await import('@/app/admin/(dashboard)/products/actions');

      mockPrisma.product.findUnique.mockResolvedValueOnce({
        id: 'prod-edit-1',
        stock: 5,
        images: [
          { id: 'img-a', url: 'https://example.com/a.webp', isPrimary: true, sortOrder: 0 },
          { id: 'img-b', url: 'https://example.com/b.webp', isPrimary: false, sortOrder: 1 },
          { id: 'img-c', url: 'https://example.com/c.webp', isPrimary: false, sortOrder: 2 },
        ],
      });

      // Remove img-b, move img-c first & replace its URL, keep img-a second, add new image d.webp as primary
      const updatedImages = [
        { id: 'img-c', url: 'https://example.com/c-replaced.webp', isPrimary: false, sortOrder: 0 },
        { id: 'img-a', url: 'https://example.com/a.webp', isPrimary: false, sortOrder: 1 },
        { url: 'https://example.com/d-new.webp', isPrimary: true, sortOrder: 2 },
      ];

      const res: any = await updateProductAction(
        'prod-edit-1',
        makeFormData({
          name: 'Edited Camera',
          slug: 'edited-camera',
          sku: 'EDIT-CAM-1',
          barcode: '',
          categoryId: 'cat-1',
          sellingPrice: '4500',
          stock: '5',
          description: 'Updated description for multi-image camera product.',
          imagesJson: JSON.stringify(updatedImages),
          isActive: 'on',
        })
      );

      expect(res).toEqual({ success: true, productId: 'prod-edit-1' });
      expect(mockTx.productImage.deleteMany).toHaveBeenCalledWith({
        where: { id: { in: ['img-b'] }, productId: 'prod-edit-1' },
      });
      expect(mockTx.productImage.update).toHaveBeenCalledWith({
        where: { id: 'img-c' },
        data: {
          url: 'https://example.com/c-replaced.webp',
          altText: null,
          isPrimary: false,
          sortOrder: 0,
        },
      });
      expect(mockTx.productImage.createMany).toHaveBeenCalledWith({
        data: [
          {
            productId: 'prod-edit-1',
            url: 'https://example.com/d-new.webp',
            altText: null,
            isPrimary: true,
            sortOrder: 2,
          },
        ],
      });
    });

    it('validates image format and file size in /api/admin/upload and uploads valid files to Supabase Storage', async () => {
      const { POST } = await import('@/app/api/admin/upload/route');

      // 1. Reject invalid format (SVG / EXE / PDF)
      const badFormatFd = new FormData();
      badFormatFd.append(
        'file',
        new File([new Uint8Array([1, 2, 3])], 'malware.svg', { type: 'image/svg+xml' })
      );
      const badFormatReq = new NextRequest('http://localhost:3000/api/admin/upload', {
        method: 'POST',
        body: badFormatFd,
      });
      const badFormatRes = await POST(badFormatReq);
      expect(badFormatRes.status).toBe(400);
      const badFormatJson = await badFormatRes.json();
      expect(badFormatJson.error).toContain('Invalid file format');

      // 2. Reject oversized file (> 5MB)
      const oversizedBytes = new Uint8Array(5 * 1024 * 1024 + 10);
      const bigFd = new FormData();
      bigFd.append('file', new File([oversizedBytes], 'huge.png', { type: 'image/png' }));
      const bigReq = new NextRequest('http://localhost:3000/api/admin/upload', {
        method: 'POST',
        body: bigFd,
      });
      const bigRes = await POST(bigReq);
      expect(bigRes.status).toBe(400);
      const bigJson = await bigRes.json();
      expect(bigJson.error).toContain('5MB');

      // 3. Valid WEBP upload via Supabase Storage
      mockListBuckets.mockResolvedValueOnce({ data: [{ name: 'product-images' }] });
      mockUpload.mockResolvedValueOnce({ error: null });
      mockGetPublicUrl.mockReturnValueOnce({
        data: {
          publicUrl:
            'https://icjuiykdcoemxtqgdqzk.supabase.co/storage/v1/object/public/product-images/products/test.webp',
        },
      });

      const validFd = new FormData();
      validFd.append(
        'file',
        new File([new Uint8Array([82, 73, 70, 70])], 'camera.webp', { type: 'image/webp' })
      );
      validFd.append('folder', 'products');
      const validReq = new NextRequest('http://localhost:3000/api/admin/upload', {
        method: 'POST',
        body: validFd,
      });
      const validRes = await POST(validReq);
      expect(validRes.status).toBe(200);
      const validJson = await validRes.json();
      expect(validJson.success).toBe(true);
      expect(validJson.storageProvider).toBe('SUPABASE');
      expect(validJson.url).toContain('/product-images/products/');
    });
  });
});
