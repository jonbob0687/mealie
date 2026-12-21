import { onUnmounted, ref, watch } from "vue";
import type { LocationQuery } from "vue-router";

/** Time to wait after the last scale change before the URL changes, so quick taps make one history update. */
export const SCALE_QUERY_DELAY_MS = 300;

export function parseScale(value: unknown): number {
  const scale = parseFloat(String(value ?? ""));
  return scale > 0 && Number.isFinite(scale) ? scale : 1;
}

/** The URL holds at most three decimals, for example 0.333 for a third. */
export function formatScale(scale: number): string {
  return String(Math.round(scale * 1000) / 1000);
}

/**
 * Keeps the recipe scale in the `?scale=` query of the URL.
 *
 * The URL is the source of the scale: links from the meal plan, bookmarks, the back and forward
 * buttons and a reload of the page all show the scale that is in the URL. A scale of 1 removes
 * the query. The URL changes with `router.replace`, so scale changes do not add history entries.
 */
export function useRecipeScaleQuery() {
  const route = useRoute();
  const router = useRouter();
  const recipePath = route.path;

  const scale = ref(parseScale(route.query.scale));

  let timer: ReturnType<typeof setTimeout> | null = null;

  function writeQuery() {
    timer = null;
    if (route.path !== recipePath) {
      return;
    }

    const next = scale.value === 1 ? undefined : formatScale(scale.value);
    const current = route.query.scale ?? undefined;
    if (current === next) {
      return;
    }

    // Read the query now, so a change that another part of the page made in the meantime stays
    const query: LocationQuery = { ...route.query };
    if (next === undefined) {
      delete query.scale;
    }
    else {
      query.scale = next;
    }
    router.replace({ query });
  }

  watch(scale, () => {
    if (timer) {
      clearTimeout(timer);
    }
    timer = setTimeout(writeQuery, SCALE_QUERY_DELAY_MS);
  });

  watch(() => route.query.scale, (value) => {
    if (route.path !== recipePath) {
      return;
    }

    const fromUrl = parseScale(value);
    if (formatScale(fromUrl) !== formatScale(scale.value)) {
      scale.value = fromUrl;
    }
  });

  onUnmounted(() => {
    if (timer) {
      clearTimeout(timer);
    }
  });

  return { scale };
}
