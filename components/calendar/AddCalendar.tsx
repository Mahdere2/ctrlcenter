"use client";

import { useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { buttonClasses } from "@/lib/buttons";
import type { CalendarBoard } from "@/lib/calendar-page";
import type { Openers } from "@/lib/visibility";
import { fetchWithReauth } from "@/components/admin/reauth";
import { controlClasses, fieldLabelClasses } from "@/components/admin/ui";

type Added = { board: string; who: Openers; upcoming: number };

// Who can open a board, as Boards & widgets sums it up: "Everyone",
// "Members", "Admins and 2 more", "Admins only".
function summary(who: Openers): string {
  if (who.level === "everyone") return "Everyone";
  if (who.level === "members") return "Members";
  return who.level === "some" ? `Admins and ${who.named} more` : "Admins only";
}

// The same in a sentence, after a board's name: "which everyone can open,
// signed in or not".
function opens(who: Openers): string {
  if (who.level === "everyone") return "which everyone can open, signed in or not";
  if (who.level === "members") return "which members can open";
  return who.level === "some" ? `which admins and ${who.named} more can open` : "which only admins can open";
}

// And what that means for the calendar's events.
function sees(who: Openers): string {
  if (who.level === "everyone") return "anyone will see this calendar's events and their notes";
  if (who.level === "members") return "everyone signed in will see this calendar's events and their notes";
  return who.level === "some" ? "they'll see this calendar's events and their notes" : "only they will see this calendar's events";
}

// An admin with no calendar adds one right here (#839), by pasting its
// address, in place of following a link to Boards & widgets. A calendar is
// a Calendar card on a board, and who can open that board sees its events,
// so before it's added the card names the board it will go on and who that
// is, and with more than one board lets the admin choose. The server reads
// the address first and says why one that isn't a calendar wasn't added.
export default function AddCalendar({ boards, chosen }: { boards: readonly CalendarBoard[]; chosen: string }) {
  const router = useRouter();
  const fieldId = useId();
  const noteId = useId();
  const boardId = useId();
  const whoId = useId();
  const [url, setUrl] = useState("");
  const [board, setBoard] = useState(boards.some((b) => b.id === chosen) ? chosen : (boards[0]?.id ?? ""));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [added, setAdded] = useState<Added | null>(null);
  // Where the focus goes once it's answered: what it said.
  const said = useRef<HTMLParagraphElement>(null);
  const target = boards.find((b) => b.id === board);
  const several = boards.length > 1;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    // Pasted without its scheme, "calendar.example.com/family.ics" is a web
    // address all the same.
    const pasted = url.trim();
    const schemed = /^[a-z][a-z0-9+.-]*:/i.test(pasted) && !/^[^/]+:\d+(\/|$)/.test(pasted);
    const address = !pasted || schemed ? pasted : `https://${pasted}`;
    setBusy(true);
    setProblem("");
    try {
      const res = await fetchWithReauth("/api/calendar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: address, ...(target ? { board: target.id } : {}) }),
      });
      const body = (await res.json().catch(() => null)) as (Partial<Added> & { error?: string; reauthRequired?: boolean }) | null;
      if (!res.ok) {
        flushSync(() => setProblem(body?.reauthRequired ? "Adding a calendar needs you to confirm it's you. Nothing was added." : (body?.error ?? "The calendar couldn't be added.")));
        said.current?.focus();
        return;
      }
      flushSync(() => {
        setAdded({ board: body?.board ?? target?.name ?? "your board", who: body?.who ?? target?.who ?? { level: "admins", named: 0 }, upcoming: body?.upcoming ?? 0 });
        setUrl("");
      });
      said.current?.focus();
      // The page is drawn again, with the calendar on it.
      router.refresh();
    } catch {
      flushSync(() => setProblem("The calendar couldn't be added: the server didn't answer."));
      said.current?.focus();
    } finally {
      setBusy(false);
    }
  }

  const field = (
    <label htmlFor={fieldId} className="flex min-w-0 flex-1 flex-col gap-1.5 text-sm">
      <span className={fieldLabelClasses}>Calendar address</span>
      <input
        id={fieldId}
        type="text"
        inputMode="url"
        required
        autoComplete="off"
        spellCheck={false}
        placeholder="https://…/family.ics"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        aria-describedby={`${noteId} ${whoId}`}
        className={controlClasses}
      />
    </label>
  );
  const button = (
    // Not disabled while it's adding, which would drop the focus to the page:
    // a second press is ignored.
    <button type="submit" aria-disabled={busy} className={`${buttonClasses("primary", "md", { tall: true })} aria-disabled:cursor-wait aria-disabled:opacity-70`}>
      {busy ? "Adding…" : "Add calendar"}
    </button>
  );
  const named = (name: string): ReactNode => <span className="font-medium text-ink-90">{name}</span>;

  return (
    <section className="glass-card max-w-3xl p-6">
      <h2 className="text-base font-semibold">Add a calendar</h2>
      <p id={noteId} className="mt-1 text-sm text-ink-60">
        Paste a calendar&apos;s iCal address: Google Calendar&apos;s &ldquo;secret address in iCal format&rdquo;, an iCloud or Outlook
        published calendar, or a Nextcloud calendar&apos;s link. Its events join the rest on this page.
      </p>
      <form onSubmit={submit} className="mt-4 flex flex-col gap-3">
        {several ? (
          <>
            {field}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <label htmlFor={boardId} className="flex min-w-0 flex-1 flex-col gap-1.5 text-sm sm:max-w-sm">
                <span className={fieldLabelClasses}>Board</span>
                <select id={boardId} value={board} onChange={(e) => setBoard(e.target.value)} aria-describedby={whoId} className={controlClasses}>
                  {boards.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} — {summary(b.who)}
                    </option>
                  ))}
                </select>
              </label>
              {button}
            </div>
          </>
        ) : (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            {field}
            {button}
          </div>
        )}
        {target && (
          <p id={whoId} className="text-sm text-ink-70">
            It goes on {named(target.name)}, {opens(target.who)}: {sees(target.who)}.
          </p>
        )}
      </form>
      {problem && (
        <p ref={said} tabIndex={-1} role="alert" className="mt-3 text-sm text-status-down">
          {problem}
        </p>
      )}
      {added && !problem && (
        <p ref={said} tabIndex={-1} role="status" className="mt-4 rounded-lg border border-fg/15 bg-fg/[0.06] px-4 py-3 text-sm text-ink-90">
          <strong className="font-semibold">Added</strong>, as a Calendar card on {added.board}, {opens(added.who)}. {added.upcoming === 0 ? "It has no upcoming events yet." : ""}
        </p>
      )}
      <p className="mt-3 text-xs text-ink-55">
        One that needs a username and password is added in{" "}
        <Link href="/admin/boards" className="underline underline-offset-2 hover:text-ink-80">
          Boards &amp; widgets
        </Link>
        , where you also choose who can open each board.
      </p>
    </section>
  );
}
