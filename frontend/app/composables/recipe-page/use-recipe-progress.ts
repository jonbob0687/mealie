import { useEventListener, useSessionStorage } from "@vueuse/core";
import { computed, watch } from "vue";

/** Progress that nobody changed for this long is cleared, so the next cook of the recipe starts clean. */
export const RECIPE_PROGRESS_EXPIRY_MS = 24 * 60 * 60 * 1000;

export function recipeProgressKeys(recipeId: string) {
  return {
    steps: `recipe-steps:${recipeId}:completed`,
    ingredients: `recipe-ingredients:${recipeId}:checked`,
    updatedAt: `recipe-progress:${recipeId}:updated-at`,
    scrollPrefix: `recipe-scroll:${recipeId}:`,
  };
}

interface ProgressSnapshot {
  steps: string[];
  ingredients: Record<string, boolean>;
}

/**
 * Owns the cook progress of one recipe in this browser tab: the completed steps, the checked
 * ingredients and the saved scroll positions. The scale is not part of it, because the URL holds
 * the scale. The step and ingredient lists read and write the same sessionStorage keys, so a
 * change here also shows in those lists.
 *
 * Progress expires `RECIPE_PROGRESS_EXPIRY_MS` after the last change.
 */
export function useRecipeProgress(recipeId: string) {
  const keys = recipeProgressKeys(recipeId);

  function readUpdatedAt() {
    const value = Number(sessionStorage.getItem(keys.updatedAt));
    return Number.isFinite(value) && value > 0 ? value : null;
  }

  function isExpired() {
    const updatedAt = readUpdatedAt();
    return updatedAt !== null && Date.now() - updatedAt > RECIPE_PROGRESS_EXPIRY_MS;
  }

  function removeScrollPositions() {
    Object.keys(sessionStorage)
      .filter(key => key.startsWith(keys.scrollPrefix))
      .forEach(key => sessionStorage.removeItem(key));
  }

  // Expired progress is removed before the lists read it, so it never shows
  if (isExpired()) {
    sessionStorage.removeItem(keys.steps);
    sessionStorage.removeItem(keys.ingredients);
    sessionStorage.removeItem(keys.updatedAt);
    removeScrollPositions();
  }

  const steps = useSessionStorage<string[]>(keys.steps, []);
  const ingredients = useSessionStorage<Record<string, boolean>>(keys.ingredients, {});

  const hasProgress = computed(() => steps.value.length > 0 || Object.values(ingredients.value).some(Boolean));

  // Progress from before expiry existed has no time, so its age starts now
  if (hasProgress.value && readUpdatedAt() === null) {
    sessionStorage.setItem(keys.updatedAt, String(Date.now()));
  }

  watch([steps, ingredients], () => {
    sessionStorage.setItem(keys.updatedAt, String(Date.now()));
  }, { deep: true });

  function clear() {
    steps.value = [];
    ingredients.value = {};
    removeScrollPositions();
    sessionStorage.removeItem(keys.updatedAt);
  }

  // A tab that stays open can pass the expiry time without a reload
  useEventListener(document, "visibilitychange", () => {
    if (document.visibilityState === "visible" && isExpired()) {
      clear();
    }
  });

  /** Clears the completed steps, the checked ingredients and the saved scroll positions. Returns a function that puts them back. */
  function clearProgress() {
    const snapshot: ProgressSnapshot = {
      steps: [...steps.value],
      ingredients: { ...ingredients.value },
    };

    clear();

    return function undo() {
      steps.value = snapshot.steps;
      ingredients.value = snapshot.ingredients;
    };
  }

  return {
    hasProgress,
    clearProgress,
  };
}
