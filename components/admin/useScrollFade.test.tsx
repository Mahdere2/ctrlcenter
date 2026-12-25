import { useRef } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { scrollFade, showIn, useScrollFade } from "./useScrollFade";

// #1268: with large text the sidebar's last page was out of sight on a
// 1440×900 screen, and nothing said the list went on.
describe("a list that fades where it goes on", () => {
  it("fades at each edge it goes on past, and nowhere when it's all there", () => {
    expect(scrollFade(0, 0, 0)).toBeNull();
    expect(scrollFade(1, 1, -40)).toBeNull();
    expect(scrollFade(0, 31, 0)).toBe("linear-gradient(to bottom, #000, #000 calc(100% - 40px), transparent calc(100% - 0px))");
    expect(scrollFade(31, 0, 0)).toBe("linear-gradient(to bottom, transparent, #000 40px, #000)");
    // Its foot below the window's: the fade is at the window's.
    expect(scrollFade(0, 0, 52)).toBe("linear-gradient(to bottom, #000, #000 calc(100% - 92px), transparent calc(100% - 52px))");
  });

  const lay = (el: HTMLElement, top: number, bottom: number) => {
    el.getBoundingClientRect = () => ({ top, bottom, height: bottom - top }) as DOMRect;
  };

  it("follows the scroll, and what's in the list", async () => {
    function List({ found = false }: { found?: boolean }) {
      const ref = useRef<HTMLUListElement>(null);
      useScrollFade(ref);
      return <ul ref={ref}>{found ? <li key="found">Found</li> : <li key="page">Page</li>}</ul>;
    }
    const { rerender } = render(<List />);
    const list = screen.getByRole("list");
    lay(list, 100, 500);
    let height = 600;
    Object.defineProperties(list, { scrollHeight: { get: () => height }, clientHeight: { value: 400 } });
    list.scrollTop = 200;
    fireEvent.scroll(list);
    // jsdom writes the gradient back its own way.
    expect(list.style.maskImage).toMatch(/^linear-gradient\((to bottom, )?transparent, [^t]*$/);
    list.scrollTop = 0;
    fireEvent.scroll(list);
    expect(list.style.maskImage).toMatch(/^linear-gradient\((to bottom, )?(?!transparent).*transparent/);
    // The pages gave way to the two a search found, which all fit.
    height = 400;
    rerender(<List found />);
    await waitFor(() => expect(list.style.maskImage).toBe(""));
  });

  // A phone's menu scrolls whole: its list kept the fade it opened with, and
  // its last pages couldn't be seen.
  it("leaves a list that something around it scrolls alone", () => {
    function Menu() {
      const ref = useRef<HTMLUListElement>(null);
      useScrollFade(ref, false);
      return <ul ref={ref} />;
    }
    render(<Menu />);
    const list = screen.getByRole("list");
    lay(list, 100, window.innerHeight + 175);
    fireEvent.scroll(window);
    expect(list.style.maskImage).toBe("");
  });

  it("brings an item clear of the fade, and leaves one in sight where it is", () => {
    const list = document.createElement("div");
    const item = document.createElement("a");
    lay(list, 100, 500);
    list.scrollTop = 50;
    lay(item, 300, 336);
    showIn(list, item);
    expect(list.scrollTop).toBe(50);
    lay(item, 490, 526);
    showIn(list, item);
    expect(list.scrollTop).toBe(50 + 66);
    // The window ends before the list does.
    list.scrollTop = 0;
    lay(list, 100, window.innerHeight + 60);
    lay(item, window.innerHeight - 20, window.innerHeight + 16);
    showIn(list, item);
    expect(list.scrollTop).toBe(56);
    lay(list, 100, 500);
    list.scrollTop = 100;
    lay(item, 90, 126);
    showIn(list, item);
    expect(list.scrollTop).toBe(50);
  });
});
