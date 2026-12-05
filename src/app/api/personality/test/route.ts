// GET /api/personality/test -> PersonalityTest (the 20 questions; scoring stays on the server)
import { connection } from 'next/server';
import { personalityTest } from '@/lib/personality/test';
import { json } from '@/lib/store/http';

export async function GET() {
  await connection();
  return json(personalityTest());
}
