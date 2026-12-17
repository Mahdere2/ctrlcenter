"use client";

import { useId, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { buttonClasses } from "@/lib/buttons";
import { fetchWithReauth } from "@/components/admin/reauth";
import { controlClasses, fieldLabelClasses } from "@/components/admin/ui";

type Added = { board: string; everyone: boolean; upcoming: number };

// An admin with no calendar adds one right here (#839), by pasting its
// address, in place of following a link to Boards & widgets. The server
// reads the address first and says why one that isn't a calendar wasn't
// added. A calendar is a Calendar card on a board, so it says which board
// the card went on, and who that shows the events to.
export default function AddCalendar() {
  const router = useRouter();
  const fieldId = useId();
  const noteId = useId();
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [added, setAdded] = useState<Added | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setProblem("");
    try {
      const res = await fetchWithReauth("/api/calendar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const body = (await res.json().catch(() => null)) as (Partial<Added> & { error?: string; reauthRequired?: boolean }) | null;
      if (!res.ok) {
        setProblem(body?.reauthRequired ? "Adding a calendar needs you to confirm it's you. Nothing was added." : (body?.error ?? "The calendar couldn't be added."));
        return;
      }
      setAdded({ board: body?.board ?? "your board", everyone: body?.everyone === true, upcoming: body?.upcoming ?? 0 });
      setUrl("");
      // The page is drawn again, with the calendar on it.
      router.refresh();
    } catch {
      setProblem("The calendar couldn't be added: the server didn't answer.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="glass-card max-w-3xl p-6">
      <h2 className="text-base font-semibold">Add a calendar</h2>
      <p id={noteId} className="mt-1 text-sm text-ink-60">
        Paste a calendar&apos;s iCal address: Google Calendar&apos;s &ldquo;secret address in iCal format&rdquo;, an iCloud or Outlook
        published calendar, or a Nextcloud calendar&apos;s link. Its events join everything above.
      </p>
      <form onSubmit={submit} className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
        <label htmlFor={fieldId} className="flex min-w-0 flex-1 flex-col gap-1.5 text-sm">
          <span className={fieldLabelClasses}>Calendar address</span>
          <input
            id={fieldId}
            type="url"
            inputMode="url"
            required
            autoComplete="off"
            spellCheck={false}
            placeholder="https://calendar.example.com/family.ics"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            aria-describedby={noteId}
            className={controlClasses}
          />
        </label>
        <button type="submit" disabled={busy} className={`${buttonClasses("primary")} max-sm:min-h-11`}>
          {busy ? "Adding…" : "Add calendar"}
        </button>
      </form>
      {problem && (
        <p role="alert" className="mt-3 text-sm text-status-down">
          {problem}
        </p>
      )}
      {added && (
        <p role="status" className="mt-3 text-sm text-ink-80">
          Added, as a Calendar card on {added.board}. {added.everyone ? "Everyone who can open that board sees its events." : "Only the people that board is shared with see its events."}{" "}
          {added.upcoming === 0 ? "It has no upcoming events yet." : ""}
        </p>
      )}
      <p className="mt-3 text-xs text-ink-55">
        One that needs a username and password, or that belongs on another board, is added in{" "}
        <Link href="/admin/boards" className="underline underline-offset-2 hover:text-ink-80">
          Boards &amp; widgets
        </Link>
        .
      </p>
    </section>
  );
}
