"use client";

import { IconFields, IconSamples } from "./IconFields";
import { SectionHeading } from "./SectionHeading";
import type { ThemeDraft } from "./useThemeDraft";

// The Icons tab (#832): how the theme draws the icons of apps, bookmarks and
// integrations. One set for both modes, unlike the other tabs, so it says so;
// their tones and the shape's color follow each mode's own colors. The
// samples are in the page's style, which is the look being edited.
export default function IconsTab({ d }: { d: ThemeDraft }) {
  const { iconsFor, setIconPart, editMode } = d;
  return (
    <div role="tabpanel" id="tb-panel-icons" aria-labelledby="tb-tab-icons" className="space-y-4">
      <SectionHeading id="tb-icons" eyebrow="Icons">
        How your theme draws the icons of apps, bookmarks and integrations, in dark and light alike.
      </SectionHeading>
      <IconSamples label="Four icons as your theme draws them" />
      <IconFields value={iconsFor(editMode)} onChange={(patch) => setIconPart(patch, editMode)} />
    </div>
  );
}
