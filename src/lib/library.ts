import "server-only";
/** Library (coach uploads, student views) and the resource finder (curated free links + coach pins). */
import { randomUUID } from "node:crypto";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { ApiError, badRequest, must, notFound } from "@/lib/api";

export const LIBRARY_CATEGORIES = {
  formulas: "Formula notebooks",
  notes: "Notes",
  colleges: "Colleges",
  cutoffs: "Cutoffs",
  reports: "Past reports",
  papers: "Past papers & keys",
  other: "Other",
} as const;
export type LibraryCategory = keyof typeof LIBRARY_CATEGORIES;

export interface LibraryItem {
  id: string;
  category: LibraryCategory;
  title: string;
  description: string;
  mimeType: string | null;
  sizeBytes: number | null;
  url: string | null;
  hasFile: boolean;
  isNew: boolean;
  createdAt: string;
}

export async function listLibrary(f: { category?: string; q?: string } = {}): Promise<LibraryItem[]> {
  let q = supabaseAdmin().from("library_items").select("*").order("created_at", { ascending: false }).limit(500);
  if (f.category && f.category in LIBRARY_CATEGORIES) q = q.eq("category", f.category);
  if (f.q?.trim()) q = q.or(`title.ilike.%${f.q.trim().replace(/[%_,()]/g, "")}%,description.ilike.%${f.q.trim().replace(/[%_,()]/g, "")}%`);
  const { data } = await q;
  return ((data ?? []) as { id: string; category: LibraryCategory; title: string; description: string; mime_type: string | null; size_bytes: number | null; url: string | null; file_path: string | null; first_seen_at: string | null; created_at: string }[]).map((r) => ({
    id: r.id,
    category: r.category,
    title: r.title,
    description: r.description,
    mimeType: r.mime_type,
    sizeBytes: r.size_bytes,
    url: r.url,
    hasFile: !!r.file_path,
    isNew: !r.first_seen_at,
    createdAt: r.created_at,
  }));
}

const ALLOWED = /^(application\/pdf|image\/(png|jpeg|webp|gif)|text\/plain|application\/vnd\.openxmlformats-officedocument\.(spreadsheetml\.sheet|wordprocessingml\.document))$/;

export async function addLibraryItem(input: { category: string; title: string; description: string; file?: File | null; url?: string | null }) {
  if (!(input.category in LIBRARY_CATEGORIES)) throw badRequest("Choose a category.");
  if (!input.title.trim()) throw badRequest("Give it a title.");
  const db = supabaseAdmin();
  let file_path: string | null = null;
  let mime: string | null = null;
  let size: number | null = null;
  if (input.file && input.file.size > 0) {
    if (input.file.size > 25 * 1024 * 1024) throw badRequest("Files must be under 25 MB.");
    mime = input.file.type || "application/octet-stream";
    if (!ALLOWED.test(mime)) throw badRequest("Upload a PDF, image, Word, Excel or text file.");
    size = input.file.size;
    const safe = input.file.name.replace(/[^A-Za-z0-9._-]+/g, "_").slice(-80);
    file_path = `${input.category}/${randomUUID()}-${safe}`;
    const up = await db.storage.from("library").upload(file_path, Buffer.from(await input.file.arrayBuffer()), { contentType: mime, upsert: false });
    if (up.error) {
      console.error("library upload", up.error);
      throw new ApiError(500, "UPLOAD_FAILED", "Could not upload the file.");
    }
  } else if (input.url) {
    if (!/^https:\/\//.test(input.url)) throw badRequest("Links must start with https://");
  } else throw badRequest("Choose a file or paste a link.");
  return must(
    await db.from("library_items").insert({ category: input.category, title: input.title.trim().slice(0, 200), description: input.description.slice(0, 2000), file_path, mime_type: mime, size_bytes: size, url: file_path ? null : input.url }).select("id").single(),
    "save the item",
  );
}

/** Short-lived link to view a file; marks it as seen when the student opens it. */
export async function openLibraryItem(id: string, markSeen: boolean) {
  const db = supabaseAdmin();
  const { data: r } = await db.from("library_items").select("*").eq("id", id).maybeSingle();
  if (!r) throw notFound("Item not found");
  if (markSeen && !r.first_seen_at) await db.from("library_items").update({ first_seen_at: new Date().toISOString() }).eq("id", id);
  if (!r.file_path) return { url: r.url as string, mimeType: null as string | null, title: r.title as string };
  const { data } = await db.storage.from("library").createSignedUrl(r.file_path, 3600);
  if (!data?.signedUrl) throw new ApiError(500, "LINK_FAILED", "Could not open the file.");
  return { url: data.signedUrl, mimeType: r.mime_type as string | null, title: r.title as string };
}

export async function deleteLibraryItem(id: string) {
  const db = supabaseAdmin();
  const { data: r } = await db.from("library_items").select("file_path").eq("id", id).maybeSingle();
  if (r?.file_path) await db.storage.from("library").remove([r.file_path]);
  await db.from("library_items").delete().eq("id", id);
}

// ---------------------------------------------------------------------------- resources

export interface Resource {
  id: string | null; // null = built-in curated link
  title: string;
  url: string;
  source: string;
  pinned: boolean;
  embed: string | null; // youtube-nocookie embed URL when the link is a single video
}

export function youtubeEmbed(url: string): string | null {
  const m = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/|youtube\.com\/embed\/)([A-Za-z0-9_-]{11})/);
  return m ? `https://www.youtube-nocookie.com/embed/${m[1]}` : null;
}

const SUBJECT_WORD: Record<string, string> = { PHY: "Physics", CHE: "Chemistry", MAT: "Maths" };

/** Free, link-out resources for a chapter or a typed topic (no scraping, no re-hosting). */
export function curatedLinks(topic: string, subject?: string | null): Resource[] {
  const q = encodeURIComponent(topic);
  const sw = subject ? encodeURIComponent(SUBJECT_WORD[subject] ?? "") : "";
  return [
    { id: null, title: `YouTube: ${topic} — one-shot lectures`, url: `https://www.youtube.com/results?search_query=JEE+${sw}+${q}+one+shot`, source: "YouTube", pinned: false, embed: null },
    { id: null, title: `Physics Wallah (free): ${topic}`, url: `https://www.youtube.com/results?search_query=Physics+Wallah+JEE+${q}`, source: "PW", pinned: false, embed: null },
    { id: null, title: `JEE Main PYQs explained: ${topic}`, url: `https://www.youtube.com/results?search_query=JEE+Main+PYQ+${q}+solutions`, source: "YouTube", pinned: false, embed: null },
    { id: null, title: `NPTEL: ${topic}`, url: `https://www.google.com/search?q=site%3Anptel.ac.in+${q}`, source: "NPTEL", pinned: false, embed: null },
    { id: null, title: `Khan Academy: ${topic}`, url: `https://www.khanacademy.org/search?page_search_query=${q}`, source: "Khan Academy", pinned: false, embed: null },
    { id: null, title: "NCERT textbooks (free PDFs)", url: "https://ncert.nic.in/textbook.php", source: "NCERT", pinned: false, embed: null },
  ];
}

export async function resourcesFor(chapterId: string | null, topic: string): Promise<{ chapter: { id: string; name: string; subject: string } | null; pinned: Resource[]; curated: Resource[] }> {
  const db = supabaseAdmin();
  let chapter: { id: string; name: string; subject: string } | null = null;
  if (chapterId) {
    const { data } = await db.from("chapters").select("id, name, subjects!inner(code)").eq("id", chapterId).maybeSingle();
    if (data) chapter = { id: data.id, name: data.name, subject: (data as unknown as { subjects: { code: string } }).subjects.code };
  }
  const { data: rows } = chapterId ? await db.from("resources").select("*").eq("chapter_id", chapterId).order("pinned", { ascending: false }).order("created_at", { ascending: false }) : { data: [] };
  const pinned = ((rows ?? []) as { id: string; title: string; url: string; source: string; pinned: boolean }[]).map((r) => ({ id: r.id, title: r.title, url: r.url, source: r.source, pinned: r.pinned, embed: youtubeEmbed(r.url) }));
  const label = topic.trim() || chapter?.name.replace(/\s*\(.*\)$/, "") || "";
  return { chapter, pinned, curated: label ? curatedLinks(label, chapter?.subject) : [] };
}
