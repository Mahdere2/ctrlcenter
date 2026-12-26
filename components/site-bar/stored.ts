"use client";

import { createContext, useContext } from "react";
import type { SearchAlign, Settings, SiteBarBackdrop } from "@/lib/schema";

// The site bar's own settings, on Site look. The layout that draws the bar
// isn't drawn again when they're stored, so Admin hands them to the bar over
// its pages, as it does the site's look (#1269); with none, the bar goes by
// what the layout gave it.
export type SiteBarSettings = { searchField: boolean; searchAlign: SearchAlign; backdrop: SiteBarBackdrop };

export const siteBarOf = (settings: Pick<Settings, "search" | "siteBar">): SiteBarSettings => ({
  searchField: settings.search.field,
  searchAlign: settings.siteBar.searchAlign,
  backdrop: settings.siteBar.backdrop,
});

export const StoredSiteBarContext = createContext<SiteBarSettings | null>(null);

export const useStoredSiteBar = () => useContext(StoredSiteBarContext);
