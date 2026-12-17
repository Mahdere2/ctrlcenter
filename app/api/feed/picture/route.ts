import { NextRequest, NextResponse } from "next/server";
import { readPublicConfig } from "@/lib/api-auth";
import { activeFeeds } from "@/lib/nav";
import { feedUrls } from "@/lib/schema";
import { fetchFeeds } from "@/lib/feed";
import { feedPicture, pictureId } from "@/lib/feed-picture";
import { READING_PER_FEED } from "@/lib/reading";

// A story's picture on the reading page (#841), through CtrlCenter: the
// browser names a feed widget and a picture's id, never an address. The
// widget has to be one this viewer can see (on a board they can open, as the
// page decides), and the picture one of its stories', from the feed the
// server already reads; lib/feed-picture.ts holds the fetch to public
// addresses and raster pictures. Anything else answers as missing, so a
// feed on a private board says nothing of itself to a visitor.
export async function GET(request: NextRequest) {
  const { config, viewer } = await readPublicConfig(request);
  const params = request.nextUrl.searchParams;
  const missing = () => NextResponse.json({ error: "Not found" }, { status: 404 });
  const widget = activeFeeds(config, viewer).find((w) => w.id === params.get("feed"));
  const id = params.get("p") ?? "";
  if (!widget || !/^[\w-]{1,64}$/.test(id)) return missing();
  const urls = feedUrls(widget);
  const feed = await fetchFeeds(urls, READING_PER_FEED).catch(() => null);
  const image = feed?.items.find((i) => i.image && pictureId(i.image) === id)?.image;
  if (!image) return missing();
  const hosts = urls.flatMap((u) => {
    try {
      return [new URL(u).hostname.toLowerCase()];
    } catch {
      return [];
    }
  });
  const picture = await feedPicture(image, hosts);
  if (!picture) return NextResponse.json({ error: "Couldn't fetch it" }, { status: 502 });
  return new NextResponse(Buffer.from(picture.bytes), {
    headers: {
      "Content-Type": picture.type,
      // Who may see it depends on who asks.
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
