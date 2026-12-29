import { ctx } from "@/lib/server/context";
import { openFile } from "@/lib/server/files";

/** Inspection, cut and product photos, for active staff only. The browser asks again each time. */
export async function GET(request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const c = await ctx();
  if (!c.me) return new Response(null, { status: 401, headers: { "cache-control": "no-store" } });
  const file = await openFile(c, (await params).path.join("/"), request.headers.get("if-none-match"));
  if (!file) return new Response(null, { status: 404, headers: { "cache-control": "no-store" } });
  const headers = new Headers({
    etag: file.httpEtag,
    "cache-control": "private, no-cache",
    "content-type": file.httpMetadata?.contentType ?? "application/octet-stream",
    "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'none'; sandbox",
  });
  return "body" in file ? new Response(file.body as unknown as ReadableStream, { headers }) : new Response(null, { status: 304, headers });
}
