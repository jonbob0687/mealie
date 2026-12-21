import { useSessionStorage } from "@vueuse/core";
import { ref, watch, type Ref } from "vue";
import type { RecipeStep } from "~/lib/api/types/recipe";

/**
 * Tracks the instruction steps that the user marked as done.
 *
 * Steps are identified by their id, so a completed step stays completed when steps move.
 * With a storage key the state is kept in sessionStorage, so it survives when the browser
 * loads the page again, for example after the tab was in the background.
 */
export function useCompletedSteps(steps: Ref<RecipeStep[]>, storageKey?: string) {
  const completed = storageKey
    ? useSessionStorage<string[]>(storageKey, [])
    : ref<string[]>([]);

  function stepKey(index: number) {
    const id = steps.value[index]?.id;
    return id ? `id:${id}` : `idx:${index}`;
  }

  function isCompleted(index: number) {
    return completed.value.includes(stepKey(index));
  }

  function toggle(index: number) {
    const key = stepKey(index);
    completed.value = isCompleted(index)
      ? completed.value.filter(k => k !== key)
      : [...completed.value, key];
  }

  /** Marks all the given steps as not done if all of them are done. Otherwise marks all of them as done. */
  function toggleGroup(indexes: number[]) {
    const keys = indexes.map(stepKey);
    if (indexes.every(isCompleted)) {
      completed.value = completed.value.filter(key => !keys.includes(key));
    }
    else {
      completed.value = [...new Set([...completed.value, ...keys])];
    }
  }

  watch(steps, (list) => {
    const currentKeys = new Set(list.map((_, index) => stepKey(index)));
    const kept = completed.value.filter(key => currentKeys.has(key));
    if (kept.length !== completed.value.length) {
      completed.value = kept;
    }
  }, { deep: true });

  return {
    isCompleted,
    toggle,
    toggleGroup,
  };
}
