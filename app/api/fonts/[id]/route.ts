import { NextRequest, NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/api-auth";
import { FontRefusedError, NotFoundError, removeFont, renameFont } from "@/lib/config";
import { isUploadedFontId } from "@/lib/fonts";
import { fontNameSchema } from "@/lib/schema";
import { deleteFontFile, readFontFile } from "@/lib/uploads";

type Params = { params: Promise<{ id: string }> };

const notFound = () => NextResponse.json({ error: "Not found" }, { status: 404 });

// Public: a font the admin uploaded (#825), for the pages set in it, a
// signed-out visitor's among them. Its type is said and not guessed at. The
// policy is for the file opened by itself; the site's own goes out in its
// place for now (#1339).
export async function GET(_request: NextRequest, { params }: Params) {
  const { id } = await params;
  const file = await readFontFile(id);
  if (!file) return notFound();
  return new NextResponse(file, {
    headers: {
      "Content-Type": "font/woff2",
      // An id is one file's for good, so the browser asks once.
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'",
    },
  });
}

export async function PATCH(request: NextRequest, { params }: Params) {
  if (!(await isAdminRequest(request))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await params;
  if (!isUploadedFontId(id)) return notFound();
  const body = (await request.json().catch(() => null)) as { name?: unknown } | null;
  const name = fontNameSchema.safeParse(body?.name ?? "");
  if (!name.success) return NextResponse.json({ error: name.error.issues[0].message }, { status: 400 });
  try {
    return NextResponse.json(await renameFont(id, name.data));
  } catch (e) {
    if (e instanceof NotFoundError) return notFound();
    if (e instanceof FontRefusedError) return NextResponse.json({ error: e.message }, { status: 400 });
    throw e;
  }
}

export async function DELETE(request: NextRequest, { params }: Params) {
  if (!(await isAdminRequest(request))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await params;
  if (!isUploadedFontId(id)) return notFound();
  try {
    await removeFont(id);
  } catch (e) {
    if (e instanceof NotFoundError) return notFound();
    throw e;
  }
  await deleteFontFile(id);
  return NextResponse.json({ ok: true });
}
