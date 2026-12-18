import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import StreamsPage from "./StreamsPage";
import type { StreamsView } from "@/lib/streams";

// #1116: Emby, a lighter integration, says how many it plays and not what,
// so its streams are counted here and said to be, not listed.
const view = (over: Partial<StreamsView>): StreamsView => ({ streams: [], total: 0, transcoding: 0, unread: [], counted: [], any: true, ...over });
const ana = {
  source: { id: "jf", label: "Jellyfin", type: "jellyfin" as const },
  user: "Ana",
  title: "Arrival",
  paused: false,
  progress: 40,
  player: "TV",
  remote: false,
  playback: "direct" as const,
};

describe("the Streams page with Emby", () => {
  it("says Emby's streams are counted, not listed, when it alone plays", () => {
    render(<StreamsPage initial={view({ total: 3, transcoding: 1, counted: [{ id: "emby", label: "Emby", streams: 3 }] })} />);
    screen.getByText("3 on Emby are counted here, not listed.");
    expect(screen.queryByText("Nobody is watching right now.")).toBeNull();
    expect(screen.queryByText(/more not listed/)).toBeNull();
  });

  it("lists the others' beside them, and says nothing of an Emby playing nothing", () => {
    render(
      <StreamsPage
        initial={view({
          streams: [ana],
          total: 2,
          counted: [
            { id: "emby", label: "Emby", streams: 1 },
            { id: "emby-2", label: "Emby 2", streams: 0 },
          ],
        })}
      />
    );
    screen.getByText("Arrival");
    screen.getByText("1 on Emby is counted here, not listed.");
    expect(screen.queryByText(/Emby 2/)).toBeNull();
    expect(screen.queryByText(/more not listed/)).toBeNull();
  });

  it("says nobody is watching when none plays", () => {
    render(<StreamsPage initial={view({ counted: [{ id: "emby", label: "Emby", streams: 0 }] })} />);
    screen.getByText("Nobody is watching right now.");
  });
});
