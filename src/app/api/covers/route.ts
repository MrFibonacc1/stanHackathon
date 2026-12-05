// GET /api/covers -> { upload, ai, styles }   |   POST /api/covers (multipart: file, advertiserId | viewer; token in x-weft-token) -> { url, source }
import { connection } from 'next/server';
import { COVER_MAX_BYTES, COVER_STYLES, CoverError, imageProviderConfigured, storeCover } from '@/lib/covers';
import { coverActor } from '@/lib/covers/auth';
import { syncData } from '@/lib/data/files';
import { fail, failFrom, json } from '@/lib/store/http';

export async function GET() {
  await connection();
  return json({ upload: true, ai: imageProviderConfigured(), styles: COVER_STYLES });
}

export async function POST(request: Request) {
  await syncData();
  try {
    const declared = Number(request.headers.get('content-length'));
    if (Number.isFinite(declared) && declared > COVER_MAX_BYTES + 64_000) return fail('The image is too large (at most 5 MB).', 413);
    let form: FormData;
    try { form = await request.formData(); } catch { return fail('Send the image as a form upload with a "file" field.'); }
    const file = form.get('file');
    if (!file || typeof file === 'string') return fail('Add the image in a "file" field.');
    coverActor({ advertiserId: form.get('advertiserId'), viewer: form.get('viewer') }, request.headers.get('x-weft-token') ?? (form.get('token') as string | null));
    if (file.size > COVER_MAX_BYTES) throw new CoverError('The image is too large (at most 5 MB).', 413);
    const stored = await storeCover(new Uint8Array(await file.arrayBuffer()), 'upload');
    return json({ url: stored.url, source: 'upload' }, 201);
  } catch (err) {
    return failFrom(err);
  }
}
