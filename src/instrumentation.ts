// Runs once when a server instance starts.
export function register() {
  // Vercel functions can only write under /tmp: keep the local data cache there (Supabase holds the real copy).
  if (process.env.VERCEL && !process.env.WEFT_DATA_DIR) process.env.WEFT_DATA_DIR = '/tmp/weft';
}
