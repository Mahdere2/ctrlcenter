"use client";

import { createContext, useCallback, useContext, type ReactNode } from "react";
import { fontName, type FontId, type UploadedFont } from "@/lib/fonts";

// The fonts an admin uploaded (#825), by name, for whatever offers a font or
// says which is in use. The root layout gives them to someone who may choose
// a font, and no names to anyone else: what paints one is in its stylesheet
// (lib/uploaded-fonts.ts), which knows them by id.
const UploadedFontsContext = createContext<readonly UploadedFont[]>([]);

export function UploadedFontsProvider({ fonts, children }: { fonts: readonly UploadedFont[]; children: ReactNode }) {
  return <UploadedFontsContext.Provider value={fonts}>{children}</UploadedFontsContext.Provider>;
}

export function useUploadedFonts(): readonly UploadedFont[] {
  return useContext(UploadedFontsContext);
}

export function useFontName(): (id: FontId) => string {
  const uploaded = useUploadedFonts();
  return useCallback((id: FontId) => fontName(id, uploaded), [uploaded]);
}
