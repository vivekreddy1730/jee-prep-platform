import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { ApiError, badRequest, route } from "@/lib/api";
import { requireApi, STAFF } from "@/lib/auth/guard";
import { supabaseAdmin } from "@/lib/supabase/admin";

const TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" };

/** Upload a question/solution figure to the public question-images bucket (unguessable path, long cache). */
export const POST = route(async (req: Request) => {
  await requireApi(...STAFF);
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) throw badRequest("Choose an image.");
  const ext = TYPES[file.type];
  if (!ext) throw badRequest("Use a PNG, JPEG, WebP or GIF image.");
  if (file.size > 1_000_000) throw badRequest("Images must be under 1 MB. Compress it (WebP works best) and try again.");
  const path = `${new Date().toISOString().slice(0, 7)}/${randomUUID()}.${ext}`;
  const db = supabaseAdmin();
  const { error } = await db.storage.from("question-images").upload(path, Buffer.from(await file.arrayBuffer()), { contentType: file.type, cacheControl: "31536000", upsert: false });
  if (error) {
    console.error("image upload", error);
    throw new ApiError(500, "UPLOAD_FAILED", "Could not upload the image.");
  }
  const { data } = db.storage.from("question-images").getPublicUrl(path);
  return NextResponse.json({ path, publicUrl: data.publicUrl }, { status: 201 });
});
