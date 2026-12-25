import { NextRequest, NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/api-auth";
import { countFontAccounts } from "@/lib/account-prefs";
import { accountsOf } from "@/lib/accounts";
import { FontRefusedError, addFont, readConfigInternal } from "@/lib/config";
import type { UploadedFontId } from "@/lib/fonts";
import { fontNameSchema } from "@/lib/schema";
import { MAX_FONT_BYTES, NOT_WOFF2_NAME, uploadSizeProblem } from "@/lib/upload-limits";
import { deleteFontFile, fontFileSize, saveFontFile } from "@/lib/uploads";
import { readWoff2 } from "@/lib/woff2";

// The fonts an admin uploaded (#825): the list, each with how many accounts
// use it (#1340), and adding one. Admin-only, checked here and not by the
// proxy, as /api/icons is: the GET under it that serves a font's file is
// public, since every visitor's page sets text in it.

const refuse = (error: string) => NextResponse.json({ error }, { status: 400 });

export async function GET(request: NextRequest) {
  if (!(await isAdminRequest(request))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { fonts, auth } = await readConfigInternal();
  const accounts = await countFontAccounts(
    fonts.map((f) => f.id),
    accountsOf(auth).map((u) => u.id)
  );
  return NextResponse.json(await Promise.all(fonts.map(async (f) => ({ ...f, size: await fontFileSize(f.id), accounts: accounts[f.id] }))));
}

export async function POST(request: NextRequest) {
  if (!(await isAdminRequest(request))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return refuse("No file uploaded");
  if (!/\.woff2$/i.test(file.name)) return refuse(NOT_WOFF2_NAME);
  const problem = uploadSizeProblem(file.size, MAX_FONT_BYTES, "a font", "font");
  if (problem) return refuse(problem);
  const name = fontNameSchema.safeParse(form?.get("name") ?? "");
  if (!name.success) return refuse(name.error.issues[0].message);
  // What's in the file, whatever it's called.
  const data = new Uint8Array(await file.arrayBuffer());
  const font = await readWoff2(data);
  if (!font.ok) return refuse(font.error);

  const id: UploadedFontId = `upload${crypto.randomUUID().slice(0, 8)}`;
  try {
    await saveFontFile(id, data);
    const { weight, weightMax } = font;
    const added = await addFont({ id, name: name.data, weight, ...(weightMax ? { weightMax } : {}) });
    return NextResponse.json({ ...added, size: data.byteLength }, { status: 201 });
  } catch (e) {
    // Not in the list, so its file is nobody's.
    await deleteFontFile(id);
    if (e instanceof FontRefusedError) return refuse(e.message);
    throw e;
  }
}
