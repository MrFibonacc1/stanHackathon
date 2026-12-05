import type { CreatorPost } from "@/lib/api-client";
import { isInstagramPostsFile, readInstagramExportPosts } from "@/lib/creator/instagram-export";

/** Posts the analyse request accepts at once (server LIMITS.pasted). */
export const MAX_POSTS = 100;
/** Browsers struggle to open zips much bigger than this in memory. */
const MAX_ZIP_BYTES = 1.5 * 1024 ** 3;

export type ImportResult = { posts: CreatorPost[]; files: string[] };

export class ImportError extends Error {}

const baseName = (name: string) => name.split("/").pop() ?? name;
const kindOf = (name: string): "post" | "reel" => (/reels\.json$/i.test(name) ? "reel" : "post");

/**
 * Reads the member's own posts from an Instagram export, entirely in the browser:
 * the export zip, or posts_1.json / reels.json picked on their own.
 */
export async function readInstagramExport(files: File[]): Promise<ImportResult> {
  const texts: { name: string; text: string }[] = [];
  let sawHtml = false;

  for (const file of files) {
    const name = file.name.toLowerCase();
    if (name.endsWith(".zip")) {
      if (file.size > MAX_ZIP_BYTES)
        throw new ImportError("That zip is too big to open in the browser. Unzip it and pick posts_1.json (and reels.json) instead.");
      const { default: JSZip } = await import("jszip");
      let zip: Awaited<ReturnType<typeof JSZip.loadAsync>>;
      try {
        zip = await JSZip.loadAsync(file);
      } catch {
        throw new ImportError(`Could not open ${file.name}. Is it the zip Instagram sent you?`);
      }
      const entries = Object.values(zip.files).filter((f) => !f.dir);
      sawHtml ||= entries.some((f) => /(^|\/)(posts_\d+|reels)\.html$/i.test(f.name));
      for (const f of entries.filter((f) => isInstagramPostsFile(f.name))) {
        texts.push({ name: f.name, text: await f.async("string") });
      }
    } else if (isInstagramPostsFile(name)) {
      texts.push({ name: file.name, text: await file.text() });
    } else if (/(posts_\d+|reels)\.html$/i.test(name)) {
      sawHtml = true;
    } else {
      throw new ImportError(`${file.name} is not part of an Instagram export Stan Campaigns can read. Pick the export zip, posts_1.json or reels.json.`);
    }
  }

  if (texts.length === 0) {
    throw new ImportError(
      sawHtml
        ? "This export is in HTML. Request a new one from Instagram and choose JSON as the format."
        : "No posts_1.json or reels.json found. In Instagram, download your information with “Content” included and JSON as the format.",
    );
  }

  const seen = new Set<string>();
  const posts: CreatorPost[] = [];
  for (const { name, text } of texts) {
    try {
      JSON.parse(text);
    } catch {
      throw new ImportError(`${baseName(name)} is not valid JSON. Pick the file straight from the Instagram export.`);
    }
    for (const p of readInstagramExportPosts(text, kindOf(name))) {
      if (seen.has(p.id)) continue;
      seen.add(p.id);
      posts.push(p);
    }
  }
  // Newest first, so the cap keeps recent posts.
  posts.sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""));
  return { posts: posts.slice(0, MAX_POSTS), files: Array.from(new Set(texts.map((t) => baseName(t.name)))) };
}
