import { effectScope, nextTick } from "vue";
import { useSessionStorage } from "@vueuse/core";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { RECIPE_PROGRESS_EXPIRY_MS, recipeProgressKeys, useRecipeProgress } from "./use-recipe-progress";

const keys = recipeProgressKeys("recipe-1");
const scopes: ReturnType<typeof effectScope>[] = [];

function buildHarness() {
  const scope = effectScope();
  scopes.push(scope);
  const progress = scope.run(() => ({
    ...useRecipeProgress("recipe-1"),
    // the same keys as the step and ingredient lists use
    steps: useSessionStorage<string[]>(keys.steps, []),
    ingredients: useSessionStorage<Record<string, boolean>>(keys.ingredients, {}),
  }))!;
  return progress;
}

function seed({ age }: { age: number }) {
  sessionStorage.setItem(keys.steps, JSON.stringify(["id:a"]));
  sessionStorage.setItem(keys.ingredients, JSON.stringify({ "ref:x": true }));
  sessionStorage.setItem(`${keys.scrollPrefix}view:3`, JSON.stringify({ window: 900, containers: [] }));
  sessionStorage.setItem(keys.updatedAt, String(Date.now() - age));
}

describe("useRecipeProgress", () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  afterEach(async () => {
    scopes.splice(0).forEach(scope => scope.stop());
    await nextTick();
    sessionStorage.clear();
    vi.useRealTimers();
  });

  test("keeps progress that changed less than 24 hours ago", () => {
    seed({ age: RECIPE_PROGRESS_EXPIRY_MS - 60_000 });
    const { steps, ingredients, hasProgress } = buildHarness();

    expect(steps.value).toEqual(["id:a"]);
    expect(ingredients.value).toEqual({ "ref:x": true });
    expect(hasProgress.value).toBe(true);
  });

  test("clears progress that nobody changed for 24 hours", () => {
    seed({ age: RECIPE_PROGRESS_EXPIRY_MS + 60_000 });
    const { steps, ingredients, hasProgress } = buildHarness();

    expect(steps.value).toEqual([]);
    expect(ingredients.value).toEqual({});
    expect(sessionStorage.getItem(`${keys.scrollPrefix}view:3`)).toBeNull();
    expect(hasProgress.value).toBe(false);
  });

  test("starts the 24 hours again at each change", async () => {
    vi.useFakeTimers();
    seed({ age: RECIPE_PROGRESS_EXPIRY_MS - 60_000 });
    const { steps } = buildHarness();

    steps.value = ["id:a", "id:b"];
    await nextTick();

    expect(Number(sessionStorage.getItem(keys.updatedAt))).toBe(Date.now());
  });

  test("gives progress without a time a fresh time", () => {
    sessionStorage.setItem(keys.steps, JSON.stringify(["id:a"]));
    const { steps } = buildHarness();

    expect(steps.value).toEqual(["id:a"]);
    expect(sessionStorage.getItem(keys.updatedAt)).not.toBeNull();
  });

  test("clears expired progress when the tab becomes visible again", async () => {
    vi.useFakeTimers();
    seed({ age: 0 });
    const { steps } = buildHarness();

    vi.setSystemTime(Date.now() + RECIPE_PROGRESS_EXPIRY_MS + 60_000);
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    document.dispatchEvent(new Event("visibilitychange"));
    await nextTick();

    expect(steps.value).toEqual([]);
  });

  test("has no progress before a step or ingredient is checked", () => {
    expect(buildHarness().hasProgress.value).toBe(false);
  });

  test("clear progress clears steps, ingredients and scroll positions, and undo puts them back", async () => {
    seed({ age: 0 });
    const { steps, ingredients, hasProgress, clearProgress } = buildHarness();

    const undo = clearProgress();
    await nextTick();
    expect(steps.value).toEqual([]);
    expect(ingredients.value).toEqual({});
    expect(sessionStorage.getItem(`${keys.scrollPrefix}view:3`)).toBeNull();
    expect(hasProgress.value).toBe(false);

    undo();
    await nextTick();
    expect(steps.value).toEqual(["id:a"]);
    expect(ingredients.value).toEqual({ "ref:x": true });
  });
});
