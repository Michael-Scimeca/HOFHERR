import { draftMode } from 'next/headers';
import { NextResponse } from 'next/server';
import { getBaseUrl } from '@/lib/getBaseUrl';

export async function GET(req: Request) {
    const dm = await draftMode();
    dm.disable();
    return NextResponse.redirect(new URL('/', getBaseUrl(req)));
}
