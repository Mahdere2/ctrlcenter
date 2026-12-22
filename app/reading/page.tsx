import type { Metadata } from "next";
import { readPublicConfig } from "@/lib/api-auth";
import ReadingPage from "@/components/site-pages/ReadingPage";
import SiteBar from "@/components/site-bar/SiteBar";

export const metadata: Metadata = { title: "Reading" };
export const dynamic = "force-dynamic";

export default async function Reading({ searchParams }: { searchParams: Promise<{ card?: string | string[] }> }) {
  const [pub, { card }] = await Promise.all([readPublicConfig(), searchParams]);
  return <ReadingPage pub={pub} bar={<SiteBar site={pub} current="reading" here="/reading" />} card={typeof card === "string" ? card : undefined} />;
}
