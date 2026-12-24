import { describe, expect, it } from "vitest";
import { alertDelay, delayWords, failuresNeeded } from "./alert-delay";

// #1144: neither Retries' hint nor Confirmations' said when an alert would
// go out for the settings in the fields.
describe("How long an app is down before an alert goes out", () => {
  const said = (app: Parameters<typeof alertDelay>[0], confirmations = 2, interval = 5) =>
    delayWords(alertDelay(app, { interval, confirmations }));

  it("is the checks it takes, from the first after it went down", () => {
    expect(said({})).toBe("5 to 10 minutes");
    expect(said({}, 1)).toBe("up to 5 minutes");
    expect(said({}, 3, 1)).toBe("2 to 3 minutes");
    expect(said({}, 1, 1)).toBe("up to 1 minute");
  });

  it("goes by the app's own interval, an hour at most", () => {
    expect(said({ interval: 15 })).toBe("15 to 30 minutes");
    expect(said({ interval: 60 })).toBe("1 to 2 hours");
    expect(said({ interval: 60 }, 1)).toBe("up to 1 hour");
    expect(said({ interval: 1440 })).toBe("1 to 2 hours");
  });

  it("counts the time the tries themselves take, once it's a minute or more", () => {
    expect(said({ retries: 2 })).toBe("5 to 10 minutes");
    expect(said({ retries: 5, timeout: 60 })).toBe("5 to 18 minutes");
    // A check longer than the interval holds up the next one.
    expect(said({ retries: 5, timeout: 60 }, 2, 1)).toBe("1 to 14 minutes");
    // Still under way at the next minute's look, which passes over it.
    expect(said({ timeout: 60 }, 2, 1)).toBe("1 to 4 minutes");
    expect(said({ timeout: 60 }, 10, 1)).toBe("9 to 20 minutes");
    expect(said({ retries: 5, timeout: 10 }, 3, 1)).toBe("2 to 6 minutes");
  });

  it("starts a push check a minute after its job was due, on the site's interval at most", () => {
    expect(said({ checkType: "push", interval: 1440 })).toBe("6 to 11 minutes");
    expect(said({ checkType: "push", interval: 1440 }, 1)).toBe("1 to 6 minutes");
    expect(said({ checkType: "push", interval: 1 })).toBe("2 to 3 minutes");
  });
});

describe("What has to fail before an alert", () => {
  it("multiplies the tries by the checks", () => {
    expect(failuresNeeded({}, 2)).toBe("2 checks in a row have to fail");
    expect(failuresNeeded({ retries: 2 }, 2)).toBe("2 checks in a row have to fail, all 3 tries of each");
    expect(failuresNeeded({}, 1)).toBe("one check has to fail");
    expect(failuresNeeded({ retries: 1 }, 1)).toBe("one check has to fail, both tries of it");
  });

  it("leaves tries out of a push check, which makes none", () => {
    expect(failuresNeeded({ checkType: "push", retries: 2 }, 2)).toBe("2 checks in a row have to fail");
  });
});
