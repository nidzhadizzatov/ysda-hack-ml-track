import { readFile, realpath } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ file: string }> },
) {
  const { file } = await params;
  if (!/^\d+\.jpg$/.test(file)) return new Response(null, { status: 404 });
  try {
    const root = await realpath(
      resolve(process.cwd(), "..", "yandex_games_images"),
    );
    const path = await realpath(join(root, file));
    if (dirname(path) !== root) return new Response(null, { status: 404 });
    const bytes = await readFile(path);
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "public, max-age=86400",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}
