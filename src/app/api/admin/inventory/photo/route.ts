import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { adminClient } from '@/sanity/adminClient';
import { auth } from '@/auth';

const IS_DEV = process.env.NODE_ENV === 'development';
const MAX_IMAGE_BYTES = 8 * 1024 * 1024; // 8 MB
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/heic', 'image/heif']);

/**
 * POST /api/admin/inventory/photo
 * Multipart upload (`productId`, `file`) that uploads a fresh counter photo
 * directly into Sanity Assets and attaches it to the product's `image` field.
 */
export async function POST(req: Request) {
    try {
        if (!IS_DEV) {
            const session = await auth();
            if (!session?.user?.isAdmin) {
                return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
            }
        }

        const formData = await req.formData();
        const productId = String(formData.get('productId') || '').trim();
        const file = formData.get('file');

        if (!productId || !(file instanceof File)) {
            return NextResponse.json({ error: 'productId and image file are required' }, { status: 400 });
        }

        if (file.size <= 0 || file.size > MAX_IMAGE_BYTES) {
            return NextResponse.json({ error: 'Image must be smaller than 8 MB' }, { status: 400 });
        }

        const contentType = file.type || 'image/jpeg';
        if (!ALLOWED_MIME.has(contentType) && !contentType.startsWith('image/')) {
            return NextResponse.json({ error: 'Please upload a valid image file (JPG, PNG, WebP)' }, { status: 400 });
        }

        const arrayBuffer = await file.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);
        const safeName = (file.name || `product-${Date.now()}.jpg`).replace(/[^a-zA-Z0-9._-]/g, '-').toLowerCase();

        const asset = await adminClient.assets.upload('image', buffer, {
            filename: safeName,
            contentType,
        });

        await adminClient
            .patch(productId)
            .set({
                image: {
                    _type: 'image',
                    asset: {
                        _type: 'reference',
                        _ref: asset._id,
                    },
                },
            })
            .commit();

        revalidatePath('/online-orders');

        return NextResponse.json({
            success: true,
            imageUrl: asset.url,
            assetId: asset._id,
        });
    } catch (err) {
        console.error('[Inventory Photo Upload] Error:', err);
        return NextResponse.json({ error: 'Failed to upload product photo' }, { status: 500 });
    }
}
