// POST /api/viral/jobs/:job -> CollectorRun. Admin only: `Authorization: Bearer <ADMIN_PASSWORD>`.
// 503 when ADMIN_PASSWORD is unset, 401 on a wrong/missing token, 404 for an unknown job.
// Called by the .github/workflows/viral-*.yml crons so storage stays wherever the app runs.
import { connection, type NextRequest } from 'next/server';
import { fail, failFrom, json } from '@/lib/store/http';
import { readViralEnv } from '@/lib/viral/config';
import { checkAdminAuth, hasJob, runJob } from '@/lib/viral/jobs';
import { syncData } from '@/lib/data/files';

export const maxDuration = 300;

export async function POST(request: NextRequest, { params }: { params: Promise<{ job: string }> }) {
  await syncData();
  await connection();
  try {
    const env = readViralEnv();
    const auth = checkAdminAuth(request.headers.get('authorization'), env.adminPassword);
    if (auth === 'unset') return fail('Admin jobs are disabled: ADMIN_PASSWORD is not set.', 503);
    if (auth !== 'ok') return fail('Unauthorized.', 401);
    const { job: raw } = await params;
    let job: string;
    try { job = decodeURIComponent(raw).trim(); } catch { return fail('Unknown job.', 404); }
    if (!hasJob(job)) return fail(`Unknown job "${job.slice(0, 40)}".`, 404);
    const run = await runJob(job, { env });
    return json(run, run.status === 'error' ? 500 : 200);
  } catch (err) {
    return failFrom(err);
  }
}
