import { NextRequest, NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/api-auth";
import { probeCalendar } from "@/lib/calendar-fetch";
import { InvalidWidgetsError, addCalendarFeed, readConfigInternal } from "@/lib/config";
import { requireRecentAuth } from "@/lib/reauth";
import { isSavedUrl, withoutEnvSecrets } from "@/lib/secrets";

// Admin-only: add a calendar by its address, from the calendar page (#839),
// where an admin with no calendar is offered to paste one in place of
// following a link to Boards & widgets. It does what saving a Calendar
// card's address there does, and asks the same of the session: a recent
// confirmation (#378), as the server will send requests to that address.
//
// The address is read first, so one that isn't a calendar is refused with
// why, and nothing is saved. Read without the environment's calendar
// password, which belongs to another address (lib/calendar-fetch).
const ADDRESS = /^(https?|webcal):\/\//i;
const MAX_ADDRESS = 2000;

export async function POST(request: NextRequest) {
  if (!(await isAdminRequest(request))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = await request.json().catch(() => null);
  const url = typeof body?.url === "string" ? body.url.trim() : "";
  if (!url) return NextResponse.json({ error: "Paste the calendar's address" }, { status: 400 });
  if (url.length > MAX_ADDRESS || !ADDRESS.test(url)) {
    return NextResponse.json({ error: "A calendar's address starts with https://, http:// or webcal://" }, { status: 400 });
  }
  const { auth, widgets } = await readConfigInternal();
  if (widgets.some((w) => w.type === "calendar" && isSavedUrl(url, w.url))) {
    return NextResponse.json({ error: "That calendar is already on a board" }, { status: 409 });
  }
  const recent = await requireRecentAuth(request, auth);
  if (!recent.ok) return recent.response;

  const probe = await withoutEnvSecrets(() => probeCalendar(url));
  if (!probe.ok) {
    return NextResponse.json(
      { error: `That address didn't answer with a calendar${probe.error ? `: ${probe.error}` : ""}. Check it's the calendar's iCal address.` },
      { status: 422 }
    );
  }
  try {
    const { board } = await addCalendarFeed(url);
    return NextResponse.json({ board: board.name, everyone: board.visibility === "public", upcoming: probe.count }, { status: 201 });
  } catch (e) {
    if (e instanceof InvalidWidgetsError) return NextResponse.json({ error: e.message }, { status: 400 });
    throw e;
  }
}
