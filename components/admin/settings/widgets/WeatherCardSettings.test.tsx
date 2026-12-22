import { useState } from "react";
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { newInstance, widgetInstanceSchema, widgetInstanceUpdateSchema } from "@/lib/schema";
import WeatherCardSettings from "./WeatherCardSettings";

// What a weather card shows with the weather now (#1226).
function setup() {
  let latest = newInstance("weather", "sky");
  function Harness() {
    const [w, setW] = useState(latest);
    return (
      <WeatherCardSettings
        w={w}
        label="Weather"
        groups={[]}
        tags={[]}
        integrations={[]}
        onChange={(patch) => {
          latest = { ...latest, ...(typeof patch === "function" ? patch(latest) : patch) };
          setW(latest);
        }}
      />
    );
  }
  render(<Harness />);
  return { user: userEvent.setup(), stored: () => latest };
}

describe("WeatherCardSettings", () => {
  it("starts with the weather now, and asks how many hours and days once there are some", async () => {
    const { user, stored } = setup();
    expect(stored()).toEqual({ id: "sky", type: "weather", show: "now", hours: 6, days: 5 });
    expect(screen.queryByLabelText("Hours ahead")).toBeNull();
    await user.selectOptions(screen.getByLabelText(/^Shows/), "Now and the next days");
    await user.selectOptions(screen.getByLabelText("Days, with today"), "7");
    await user.selectOptions(screen.getByLabelText("Hours ahead"), "12");
    expect(stored()).toEqual({ id: "sky", type: "weather", show: "days", hours: 12, days: 7 });
    // As the server takes it: numbers, not the select's strings.
    expect(widgetInstanceUpdateSchema.safeParse(stored()).success).toBe(true);
  });

  it("says where the place is set", () => {
    setup();
    expect(screen.getByRole("link", { name: "General" }).getAttribute("href")).toBe("/admin/general");
  });

  it("takes a card saved without them, by a script from before", () => {
    expect(widgetInstanceUpdateSchema.safeParse({ id: "sky", type: "weather" }).success).toBe(true);
    expect(widgetInstanceUpdateSchema.safeParse({ id: "sky", type: "weather", show: "week" }).success).toBe(false);
  });

  it("reads a card from before, or edited by hand, as one that shows something", () => {
    expect(widgetInstanceSchema.parse({ id: "sky", type: "weather" })).toMatchObject({ show: "now", hours: 6, days: 5 });
    expect(widgetInstanceSchema.parse({ id: "sky", type: "weather", show: "week", hours: 8, days: "7" })).toMatchObject({ show: "now", hours: 6, days: 5 });
  });
});
