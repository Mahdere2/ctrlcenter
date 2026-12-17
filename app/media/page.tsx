import type { Metadata } from "next";
import { readPublicConfig } from "@/lib/api-auth";
import { MediaRoutePage } from "@/components/site-pages/MediaPage";
import SiteBar from "@/components/site-bar/SiteBar";

export const metadata: Metadata = { title: "Media" };
export const dynamic = "force-dynamic";

// The household's Media page (#840), gated in MediaRoutePage.
export default async function Media() {
  const pub = await readPublicConfig();
  return <MediaRoutePage pub={pub} bar={<SiteBar site={pub} current="media" here="/media" />} />;
}
