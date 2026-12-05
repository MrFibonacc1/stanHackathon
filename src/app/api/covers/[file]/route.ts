// GET /api/covers/[file]: covers saved locally when Supabase Storage is not configured.
import fs from 'node:fs';
import path from 'node:path';
import { localCoverDir } from '@/lib/covers';
import { fail } from '@/lib/store/http';

const TYPES: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

export async function GET(_request: Request, ctx: { params: Promise<{ file: string }> }) {
  const { file } = await ctx.params;
  const m = /^(upload|ai)-\d{4}-\d{2}-\d{2}-[a-f0-9]{18}\.(jpg|png|webp)$/.exec(file);
  if (!m) return fail('Not found.', 404);
  try {
    const bytes = fs.readFileSync(path.join(localCoverDir(), file));
    return new Response(bytes, { headers: { 'content-type': TYPES[m[2]], 'cache-control': 'public, max-age=31536000, immutable' } });
  } catch {
    return fail('Not found.', 404);
  }
}
