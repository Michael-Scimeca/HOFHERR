import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { adminClient } from '@/sanity/adminClient';
import { getActiveStaffActor, logAdminAudit } from '@/lib/adminAudit';

const MAX_BYTES = 3 * 1024 * 1024;
const TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

/** POST multipart { staffId, file }: saves an employee's face photo, shown in the navbar when they sign in. */
export async function POST(req: Request) {
    const session = await auth();
    if (!session?.user?.isAdmin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    const actor = await getActiveStaffActor(session.user.name || session.user.email);
    if (actor.role !== 'owner' && actor.role !== 'manager') {
        return NextResponse.json({ error: 'Only an owner or manager can change staff photos.' }, { status: 403 });
    }
    try {
        const form = await req.formData();
        const staffId = String(form.get('staffId') || '');
        const file = form.get('file');
        if (!staffId || !(file instanceof File)) return NextResponse.json({ error: 'Pick a photo first.' }, { status: 400 });
        if (!TYPES.has(file.type)) return NextResponse.json({ error: 'Use a JPG, PNG or WebP photo.' }, { status: 400 });
        if (file.size > MAX_BYTES) return NextResponse.json({ error: 'Photo must be under 3 MB.' }, { status: 400 });
        const member = await adminClient.fetch<{ _id: string; name: string } | null>(
            `*[_type == "staffMember" && _id == $id][0]{ _id, name }`, { id: staffId });
        if (!member) return NextResponse.json({ error: 'Staff member not found.' }, { status: 404 });
        const asset = await adminClient.assets.upload('image', Buffer.from(await file.arrayBuffer()), {
            filename: `staff-${staffId}.${file.type.split('/')[1]}`,
            contentType: file.type,
        });
        const photoUrl = `${asset.url}?w=160&h=160&fit=crop&crop=faces`;
        await adminClient.patch(staffId).set({ photoUrl }).commit();
        await logAdminAudit({ actor, action: 'staff_photo_updated', target: member.name, details: 'Updated staff profile photo' });
        return NextResponse.json({ ok: true, photoUrl });
    } catch (err) {
        console.error('[staff-photo]', err);
        return NextResponse.json({ error: 'Could not save the photo.' }, { status: 500 });
    }
}
