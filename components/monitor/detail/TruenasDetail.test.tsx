import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import type { TruenasDetail as TruenasDetailData } from "@/lib/services/truenas";
import TruenasDetail from "./TruenasDetail";

// TrueNAS's page (#515) with a list that didn't come back (#1138): it said
// "None active" of alerts it hadn't read.

const data: TruenasDetailData = { pools: [], apps: [], alerts: [], system: null, disks: [], poolDetail: [] };
const stat = (label: string) => screen.getAllByText(label).find((el) => el.tagName === "SPAN")!.parentElement!.textContent;

describe("TruenasDetail", () => {
  it("says what it couldn't read, where it said there was none", () => {
    render(<TruenasDetail data={{ ...data, unread: ["apps", "alerts"] }} />);
    expect(stat("Alerts")).toBe("Alerts—Couldn't be read");
    expect(stat("Apps running")).toBe("Apps running—Couldn't be read");
    expect(screen.getByText("TrueNAS didn't list its apps.")).toBeTruthy();
  });

  it("says there are none when there are none", () => {
    render(<TruenasDetail data={data} />);
    expect(stat("Alerts")).toBe("Alerts0None active");
    expect(screen.getByText("No apps installed.")).toBeTruthy();
  });
});
