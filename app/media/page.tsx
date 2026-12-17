import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { readPublicConfig } from "@/lib/api-auth";
import { readConfigInternal } from "@/lib/config";
import { canSeeMedia, readMediaPage } from "@/lib/media";
import MediaPage from "@/components/site-pages/MediaPage";
import SiteBar from "@/components/site-bar/SiteBar";

export const metadata: Metadata = { title: "Media" };
export const dynamic = "force-dynamic";

// The household's Media page (#840). Whoever may not open it (anyone while
// it's off, but an admin; a visitor while it's for members) gets the same
// "not found" as an address that was never there.
export default async function Media() {
  const pub = await readPublicConfig();
  const { settings, integrations } = await readConfigInternal();
  const open = canSeeMedia(settings.media, pub.viewer);
  if (!open && !pub.isAdmin) notFound();
  const rows = open ? await readMediaPage(settings.media, integrations) : null;
  return <MediaPage rows={rows} isAdmin={pub.isAdmin} bar={<SiteBar site={pub} current="media" here="/media" />} />;
}
