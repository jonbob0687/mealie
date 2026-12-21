import { defineComponent, h, nextTick } from "vue";
import { mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { resetRecipeScrollRestore, useRecipeScrollRestore } from "./use-recipe-scroll-restore";

const BASE_KEY = "recipe-scroll:test-recipe:view";
const STORAGE_KEY = `${BASE_KEY}:0`;

function mountHarness() {
  let api!: ReturnType<typeof useRecipeScrollRestore>;
  const wrapper = mount(defineComponent({
    setup() {
      api = useRecipeScrollRestore({ storageKey: BASE_KEY });
      return () => h("div");
    },
  }));
  return { wrapper, api };
}

function setLandingUrl(path: string) {
  vi.spyOn(performance, "getEntriesByType").mockReturnValue([
    { name: `http://localhost${path}` } as PerformanceEntry,
  ]);
}

describe("useRecipeScrollRestore", () => {
  let scrollTo: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    sessionStorage.clear();
    resetRecipeScrollRestore();
    window.history.replaceState(null, "", "/g/home/r/test-recipe");
    scrollTo = vi.fn();
    window.scrollTo = scrollTo as unknown as typeof window.scrollTo;
    Object.defineProperty(document.documentElement, "scrollHeight", { configurable: true, value: 5000 });
    Object.defineProperty(window, "scrollY", { configurable: true, writable: true, value: 0 });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test("does not save before the recipe renders", () => {
    const { wrapper } = mountHarness();

    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));

    expect(sessionStorage.getItem(STORAGE_KEY)).toBeNull();
    wrapper.unmount();
  });

  test("saves the scroll position when the page is hidden", async () => {
    setLandingUrl("/g/home");
    const { wrapper, api } = mountHarness();
    await api.restoreIfReturning();
    window.scrollY = 1200;

    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));

    expect(JSON.parse(sessionStorage.getItem(STORAGE_KEY)!)).toEqual({ window: 1200, containers: [] });
    wrapper.unmount();
  });

  test("does not save after the URL changed to the next page", async () => {
    setLandingUrl("/g/home");
    const { wrapper, api } = mountHarness();
    await api.restoreIfReturning();
    window.scrollY = 1200;
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));

    window.history.pushState(null, "", "/g/home");
    window.scrollY = 0;
    document.dispatchEvent(new Event("visibilitychange"));

    expect(JSON.parse(sessionStorage.getItem(STORAGE_KEY)!)).toEqual({ window: 1200, containers: [] });
    wrapper.unmount();
  });

  test("restores the position when the browser loads the recipe page again", async () => {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ window: 1200, containers: [] }));
    setLandingUrl("/g/home/r/test-recipe");

    const { api } = mountHarness();
    await api.restoreIfReturning();
    await nextTick();

    expect(scrollTo).toHaveBeenCalledWith({ top: 1200, behavior: "instant" });
  });

  test("restores only once per page load", async () => {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ window: 1200, containers: [] }));
    setLandingUrl("/g/home/r/test-recipe");

    await mountHarness().api.restoreIfReturning();
    scrollTo.mockClear();
    await mountHarness().api.restoreIfReturning();

    expect(scrollTo).not.toHaveBeenCalled();
  });

  test("restores the position after the back or forward button", async () => {
    setLandingUrl("/g/home");
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ window: 1200, containers: [] }));

    window.dispatchEvent(new PopStateEvent("popstate"));
    await mountHarness().api.restoreIfReturning();

    expect(scrollTo).toHaveBeenCalledWith({ top: 1200, behavior: "instant" });
  });

  test("keeps a separate position for each history entry", async () => {
    setLandingUrl("/g/home");
    window.history.replaceState({ position: 4 }, "");
    sessionStorage.setItem(`${BASE_KEY}:3`, JSON.stringify({ window: 1200, containers: [] }));
    sessionStorage.setItem(`${BASE_KEY}:4`, JSON.stringify({ window: 700, containers: [] }));

    window.dispatchEvent(new PopStateEvent("popstate"));
    await mountHarness().api.restoreIfReturning();

    expect(scrollTo).toHaveBeenCalledWith({ top: 700, behavior: "instant" });
  });

  test("a link to the recipe starts at the top and drops the old position of that entry", async () => {
    setLandingUrl("/g/home");
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ window: 1200, containers: [] }));

    await mountHarness().api.restoreIfReturning();

    expect(scrollTo).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  test("does not restore after navigation inside the app", async () => {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ window: 1200, containers: [] }));
    setLandingUrl("/g/home");

    await mountHarness().api.restoreIfReturning();

    expect(scrollTo).not.toHaveBeenCalled();
  });
});
