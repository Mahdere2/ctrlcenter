import { afterEach, describe, expect, it, vi } from "vitest";
import { focusWhereLost } from "./focusWhereLost";

describe("focusWhereLost (#1197)", () => {
  const button = (name: string) => {
    const el = document.body.appendChild(document.createElement("button"));
    el.textContent = name;
    return el;
  };
  const frames: FrameRequestCallback[] = [];
  const frame = () => frames.splice(0).forEach((f) => f(0));
  vi.stubGlobal("requestAnimationFrame", (f: FrameRequestCallback) => frames.push(f));
  afterEach(() => {
    document.body.replaceChildren();
    frames.length = 0;
  });

  it("waits for the control to go, and for what takes its place", () => {
    const going = button("field");
    going.focus();
    let next: HTMLElement | null = null;
    focusWhereLost(() => next);
    frame();
    expect(document.activeElement).toBe(going);
    going.remove();
    frame();
    next = button("pencil");
    frame();
    expect(document.activeElement).toBe(next);
    expect(frames).toHaveLength(0);
  });

  it("leaves focus that went somewhere else, and stops looking in the end", () => {
    const going = button("field");
    const [other, back] = [button("other"), button("pencil")];
    going.focus();
    focusWhereLost(() => back);
    other.focus();
    frame();
    going.remove();
    frame();
    expect(document.activeElement).toBe(other);
    focusWhereLost(() => back);
    for (let i = 0; i < 20; i++) frame();
    expect(frames).toHaveLength(0);
  });
});
