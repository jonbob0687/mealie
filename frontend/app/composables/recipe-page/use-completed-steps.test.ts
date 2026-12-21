import { effectScope, nextTick, ref } from "vue";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { useCompletedSteps } from "./use-completed-steps";
import type { RecipeStep } from "~/lib/api/types/recipe";

const STORAGE_KEY = "recipe-steps:test-recipe:completed";

function step(id: string, title = ""): RecipeStep {
  return { id, title, text: `text ${id}`, ingredientReferences: [], noteReferences: [] };
}

const scopes: ReturnType<typeof effectScope>[] = [];

function buildHarness(initialSteps: RecipeStep[], storageKey: string | null = STORAGE_KEY) {
  const steps = ref<RecipeStep[]>(initialSteps);
  const scope = effectScope();
  scopes.push(scope);
  const completed = scope.run(() => useCompletedSteps(steps, storageKey ?? undefined))!;
  return { steps, scope, ...completed };
}

describe("useCompletedSteps", () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  afterEach(async () => {
    scopes.splice(0).forEach(scope => scope.stop());
    await nextTick();
    sessionStorage.clear();
  });

  test("toggles a step", () => {
    const { isCompleted, toggle } = buildHarness([step("a"), step("b")]);

    toggle(1);
    expect(isCompleted(0)).toBe(false);
    expect(isCompleted(1)).toBe(true);

    toggle(1);
    expect(isCompleted(1)).toBe(false);
  });

  test("restores completed steps after the page loads again", async () => {
    const first = buildHarness([step("a"), step("b")]);
    first.toggle(0);
    await nextTick();
    first.scope.stop();

    const second = buildHarness([step("a"), step("b")]);
    expect(second.isCompleted(0)).toBe(true);
    expect(second.isCompleted(1)).toBe(false);
  });

  test("keeps the completed step when the steps move", async () => {
    const { steps, isCompleted, toggle } = buildHarness([step("a"), step("b"), step("c")]);
    toggle(0);

    steps.value = [step("b"), step("c"), step("a")];
    await nextTick();

    expect(isCompleted(0)).toBe(false);
    expect(isCompleted(2)).toBe(true);
  });

  test("removes steps that are no longer in the recipe", async () => {
    const { steps, isCompleted, toggle } = buildHarness([step("a"), step("b")]);
    toggle(0);
    toggle(1);

    steps.value = [step("b")];
    await nextTick();
    expect(isCompleted(0)).toBe(true);

    steps.value = [step("b"), step("a")];
    await nextTick();
    expect(isCompleted(1)).toBe(false);
  });

  test("toggles a group of steps together", () => {
    const { isCompleted, toggle, toggleGroup } = buildHarness([step("a", "Sauce"), step("b"), step("c")]);
    toggle(1);

    toggleGroup([0, 1]);
    expect([isCompleted(0), isCompleted(1), isCompleted(2)]).toEqual([true, true, false]);

    toggleGroup([0, 1]);
    expect([isCompleted(0), isCompleted(1), isCompleted(2)]).toEqual([false, false, false]);
  });

  test("does not use sessionStorage without a storage key", async () => {
    const { toggle, isCompleted } = buildHarness([step("a")], null);
    toggle(0);
    await nextTick();

    expect(isCompleted(0)).toBe(true);
    expect(Object.keys(sessionStorage)).toEqual([]);
  });
});
