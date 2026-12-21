import { defineComponent, h, nextTick, reactive } from "vue";
import { mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { formatScale, parseScale, SCALE_QUERY_DELAY_MS, useRecipeScaleQuery } from "./use-recipe-scale-query";

type Query = Record<string, string | undefined>;

function mountHarness(query: Query = {}) {
  const route = reactive({ path: "/g/home/r/chili", query: { ...query } as Query });
  const replace = vi.fn(({ query }: { query: Query }) => {
    route.query = query;
    return Promise.resolve();
  });
  vi.stubGlobal("useRoute", () => route);
  vi.stubGlobal("useRouter", () => ({ replace }));

  let api!: ReturnType<typeof useRecipeScaleQuery>;
  const wrapper = mount(defineComponent({
    setup() {
      api = useRecipeScaleQuery();
      return () => h("div");
    },
  }));
  return { wrapper, route, replace, scale: api.scale };
}

describe("useRecipeScaleQuery", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  test("starts with the scale from the URL", () => {
    expect(mountHarness({ scale: "2" }).scale.value).toBe(2);
    expect(mountHarness({ scale: "abc" }).scale.value).toBe(1);
    expect(mountHarness().scale.value).toBe(1);
  });

  test("writes one URL change after quick scale changes and keeps other query values", async () => {
    const { scale, replace, route } = mountHarness({ cook: "true" });

    scale.value = 2;
    await nextTick();
    scale.value = 3;
    await nextTick();
    vi.advanceTimersByTime(SCALE_QUERY_DELAY_MS);

    expect(replace).toHaveBeenCalledOnce();
    expect(route.query).toEqual({ cook: "true", scale: "3" });
  });

  test("removes the query when the scale goes back to 1", async () => {
    const { scale, route } = mountHarness({ scale: "2" });

    scale.value = 1;
    await nextTick();
    vi.advanceTimersByTime(SCALE_QUERY_DELAY_MS);

    expect(route.query).toEqual({});
  });

  test("uses the query at the time of the write, so a cook mode change in the meantime stays", async () => {
    const { scale, route } = mountHarness();

    scale.value = 2;
    await nextTick();
    route.query = { cook: "true" };
    vi.advanceTimersByTime(SCALE_QUERY_DELAY_MS);

    expect(route.query).toEqual({ cook: "true", scale: "2" });
  });

  test("follows the URL when it changes", async () => {
    const { scale, route } = mountHarness({ scale: "3" });

    route.query = { scale: "2" };
    await nextTick();

    expect(scale.value).toBe(2);
  });

  test("does not write after the page is gone", async () => {
    const { scale, replace, wrapper } = mountHarness();

    scale.value = 2;
    await nextTick();
    wrapper.unmount();
    vi.advanceTimersByTime(SCALE_QUERY_DELAY_MS);

    expect(replace).not.toHaveBeenCalled();
  });

  test("keeps a third as a short value in the URL without changing the scale", async () => {
    const { scale, route } = mountHarness();

    scale.value = 1 / 3;
    await nextTick();
    vi.advanceTimersByTime(SCALE_QUERY_DELAY_MS);
    await nextTick();

    expect(route.query.scale).toBe("0.333");
    expect(scale.value).toBe(1 / 3);
  });

  test("parses and formats scale values", () => {
    expect(parseScale("1.5")).toBe(1.5);
    expect(parseScale("-2")).toBe(1);
    expect(parseScale(undefined)).toBe(1);
    expect(formatScale(2)).toBe("2");
    expect(formatScale(2 / 3)).toBe("0.667");
  });
});
