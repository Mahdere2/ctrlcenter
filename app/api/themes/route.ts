import { NextRequest, NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/api-auth";
import { ThemeNameTakenError, TooManyThemesError, getThemeOverrides, patchThemes, setThemeOverrides } from "@/lib/config";
import { themesInputSchema, themesPatchSchema, type ThemeEntryConfig } from "@/lib/schema";

export async function GET(request: NextRequest) {
  if (!(await isAdminRequest(request))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const themes = await getThemeOverrides();
  return NextResponse.json(themes);
}

// The Themes page sends what it changed since its last save (#1346: upsert /
// remove / order, applied to the stored gallery); a plain array replaces it
// whole.
export async function PUT(request: NextRequest) {
  if (!(await isAdminRequest(request))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = await request.json().catch(() => null);
  if (body && typeof body === "object" && !Array.isArray(body)) {
    const patch = themesPatchSchema.safeParse(body);
    if (!patch.success) {
      return NextResponse.json({ error: patch.error.issues[0]?.message ?? "Invalid themes" }, { status: 400 });
    }
    return answer(patchThemes(patch.data));
  }
  const parsed = themesInputSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }
  return answer(setThemeOverrides(parsed.data));
}

// The gallery as it's stored now, or why it isn't.
async function answer(themes: Promise<ThemeEntryConfig[]>) {
  try {
    return NextResponse.json(await themes);
  } catch (e) {
    if (e instanceof TooManyThemesError || e instanceof ThemeNameTakenError) return NextResponse.json({ error: e.message }, { status: 400 });
    throw e;
  }
}
