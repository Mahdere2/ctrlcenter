// The fonts an admin uploaded (#825): the list in config.yaml. Their files
// are lib/uploads.ts's.
import { FONTS, type UploadedFontId } from "../fonts";
import { MAX_UPLOADED_FONTS, type UploadedFontConfig } from "../schema/fonts";
import { mutate, NotFoundError, readConfigInternal } from "./store";

// A font that can't be added or renamed, with why, for the admin.
export class FontRefusedError extends Error {}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

function checkName(fonts: UploadedFontConfig[], name: string, except?: string) {
  // The bundled ones too: two of a name in a list, and no telling which is
  // chosen.
  if ([...FONTS, ...fonts].some((f) => f.id !== except && sameName(f.name, name)))
    throw new FontRefusedError(`There's already a font called ${name}. Give this one another name.`);
}

export async function listFonts(): Promise<UploadedFontConfig[]> {
  return (await readConfigInternal()).fonts;
}

export async function addFont(font: UploadedFontConfig): Promise<UploadedFontConfig> {
  return mutate((config) => {
    if (config.fonts.length >= MAX_UPLOADED_FONTS)
      throw new FontRefusedError(`You have ${config.fonts.length} uploaded fonts, and ${MAX_UPLOADED_FONTS} is the most CtrlCenter takes. Delete one first.`);
    checkName(config.fonts, font.name);
    config.fonts.push(font);
    return font;
  });
}

export async function renameFont(id: UploadedFontId, name: string): Promise<UploadedFontConfig> {
  return mutate((config) => {
    const font = config.fonts.find((f) => f.id === id);
    if (!font) throw new NotFoundError("Font not found");
    checkName(config.fonts, name, id);
    font.name = name;
    return font;
  });
}

// What uses it keeps naming it, and shows the default font (lib/fonts.ts
// isFontId): a backup that brings the font back puts everything right.
export async function removeFont(id: UploadedFontId): Promise<void> {
  return mutate((config) => {
    const at = config.fonts.findIndex((f) => f.id === id);
    if (at < 0) throw new NotFoundError("Font not found");
    config.fonts.splice(at, 1);
  });
}
