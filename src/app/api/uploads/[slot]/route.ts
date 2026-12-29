import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { redis } from "@/lib/redis";
import { isUploadSlotName, UPLOAD_SLOTS, type UploadedFile } from "@/lib/upload-slots";
import { deleteUploadedFiles, saveUpload } from "@/lib/uploads";
import { recordBlogImage, staffIdForEmail } from "@/lib/blog/posts";

const ARTWORK_UPLOADS_PER_HOUR = 30;

/**
 * Artwork uploads are open to shoppers, so cap them per IP to stop someone
 * using the server as free file hosting. Skipped when Redis isn't configured.
 */
async function overArtworkLimit(req: NextRequest, count: number) {
  if (!redis) return false;
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const key = `ratelimit:artwork:${ip}`;
  const total = await redis.incrby(key, count);
  if (total === count) await redis.expire(key, 60 * 60);
  return total > ARTWORK_UPLOADS_PER_HOUR;
}

/**
 * Saves the files in a multipart `files` field for one upload slot. The
 * browser sends a few files per request (see use-upload.ts), so a 60-page
 * brochure doesn't arrive as one huge body.
 */
export async function POST(req: NextRequest, ctx: { params: Promise<{ slot: string }> }) {
  const { slot: slotName } = await ctx.params;
  if (!isUploadSlotName(slotName)) {
    return NextResponse.json({ error: "Unknown upload type" }, { status: 404 });
  }
  const slot = UPLOAD_SLOTS[slotName];

  const session = slot.adminOnly ? await auth() : null;
  if (slot.adminOnly && !session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  // Blog images also check the staff record itself, not just the session.
  const staffId = slotName === "blogImage" ? await staffIdForEmail(session?.user?.email) : null;
  if (slotName === "blogImage" && !staffId) {
    return NextResponse.json({ error: "Only staff can do that." }, { status: 403 });
  }

  const form = await req.formData().catch(() => null);
  const files = (form?.getAll("files") ?? []).filter((f): f is File => typeof f !== "string");
  if (!files.length) {
    return NextResponse.json({ error: "No files sent" }, { status: 400 });
  }
  if (files.length > slot.maxFiles) {
    return NextResponse.json({ error: `At most ${slot.maxFiles} files` }, { status: 400 });
  }

  const types: Record<string, string> = slot.types;
  for (const file of files) {
    if (!Object.hasOwn(types, file.type)) {
      return NextResponse.json({ error: `${file.name}: file type not allowed` }, { status: 400 });
    }
    if (file.size > slot.maxBytes) {
      const mb = Math.round(slot.maxBytes / 1024 / 1024);
      return NextResponse.json({ error: `${file.name} is larger than ${mb} MB` }, { status: 400 });
    }
  }

  if (!slot.adminOnly && (await overArtworkLimit(req, files.length))) {
    return NextResponse.json(
      { error: "Too many uploads, please try again later" },
      { status: 429 }
    );
  }

  const saved: UploadedFile[] = [];
  for (const file of files) {
    const data = new Uint8Array(await file.arrayBuffer());
    const stored = await saveUpload(slotName, data, types[file.type], file.name.slice(0, 200));
    if (slotName === "blogImage") {
      // Recorded in a table of its own so no sweep of unreferenced uploads
      // removes a post's cover. If that fails, the file is not left behind.
      try {
        await recordBlogImage(stored, file.type, staffId);
      } catch (err) {
        console.error("[uploads] could not record blog image:", err);
        await deleteUploadedFiles([stored.key, ...saved.map((f) => f.key)]);
        return NextResponse.json({ error: "The image could not be saved. Try again." }, { status: 500 });
      }
    }
    saved.push(stored);
  }
  return NextResponse.json(saved);
}
