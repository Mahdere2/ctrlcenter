"use client";

import Link from "next/link";
import { buttonClasses } from "@/lib/buttons";
import { signOut } from "@/lib/sign-out";

// The sign-in page, opened while someone is signed in (#1048): who, a way
// home and a way to sign out. The form under it stays, for signing in as
// someone else.
export default function SignedInNote({ name, id }: { name: string; id: string }) {
  return (
    <section aria-label="Signed in" data-signed-in className="glass-card flex w-full max-w-sm flex-col gap-3 p-6">
      <p className="text-sm text-ink-90 [overflow-wrap:anywhere]">
        You&apos;re signed in as <strong className="font-semibold">{name}</strong>
        {name !== id && <span className="text-ink-60"> ({id})</span>}.
      </p>
      <div className="flex flex-wrap gap-2">
        <Link href="/" className={buttonClasses("primary")}>
          Go to your dashboard
        </Link>
        <button type="button" onClick={() => void signOut()} className={buttonClasses("ghost")}>
          Sign out
        </button>
      </div>
      <p className="text-xs text-ink-60">To sign in as someone else, use the form below.</p>
    </section>
  );
}
