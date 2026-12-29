import { Refusal, allow, type Ctx, type Right } from "./db.ts";

const MB = 1024 * 1024;
const IMAGES = ["image/jpeg", "image/png", "image/webp", "image/avif"];
/** The old storage buckets, now folders of one private R2 bucket: who adds files, how large, which types. */
export const FOLDERS = {
  inspections: { add: "write", max: 1_500_000, types: IMAGES },
  cuts: { add: "write", max: 1_500_000, types: IMAGES },
  "product-images": { add: "manage", max: 5 * MB, types: IMAGES },
} as const satisfies Record<string, { add: Right; max: number; types: readonly string[] }>;
export type Folder = keyof typeof FOLDERS;

/** What a file really is, from its first bytes; the name and the announced type are not trusted. */
export function imageType(b: Uint8Array): string | null {
  const text = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && text(1, 8) === "PNG\r\n\x1a\n") return "image/png";
  if (text(0, 4) === "RIFF" && text(8, 12) === "WEBP") return "image/webp";
  if (text(4, 8) === "ftyp" && ["avif", "avis"].includes(text(8, 12))) return "image/avif";
  return null;
}

/** Stores an upload under a new name. A file already there is kept: the same upload sent twice. */
export async function addFile(c: Ctx, folder: Folder, path: string, file: Blob): Promise<string> {
  const rule = FOLDERS[folder];
  allow(c, rule.add);
  if (!/^[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+)*\.[a-z]+$/.test(path)) throw new Refusal("failed");
  if (file.size > rule.max) throw new Refusal("photoTooBig");
  const body = await file.arrayBuffer();
  const type = imageType(new Uint8Array(body, 0, Math.min(16, body.byteLength)));
  if (!type || !(rule.types as readonly string[]).includes(type)) throw new Refusal("photoTooBig");
  await c.files.put(`${folder}/${path}`, body, { httpMetadata: { contentType: type }, onlyIf: { etagDoesNotMatch: "*" } });
  return path;
}

/** Every folder was private: any active member of staff may look, nobody else. */
export async function openFile(c: Ctx, key: string, ifNoneMatch: string | null) {
  allow(c, "read");
  if (!Object.hasOwn(FOLDERS, key.split("/")[0])) return null;
  return c.files.get(key, ifNoneMatch ? { onlyIf: { etagDoesNotMatch: ifNoneMatch.replace(/^W\//, "").replaceAll('"', "") } } : undefined);
}
/** Addresses of stored files for the pages, null for a path whose file is not there (some imported rows). */
export async function fileUrls(c: Ctx, folder: Folder, paths: string[]): Promise<(string | null)[]> {
  allow(c, "read");
  return Promise.all(paths.map(async (path) => ((await c.files.head(`${folder}/${path}`)) ? fileUrl(folder, path) : null)));
}
const fileUrl = (folder: Folder, path: string) => `/api/files/${folder}/${path.split("/").map(encodeURIComponent).join("/")}`;
