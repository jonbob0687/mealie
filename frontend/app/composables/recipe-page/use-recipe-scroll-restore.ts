import { useEventListener, useThrottleFn } from "@vueuse/core";
import { nextTick, onMounted, type MaybeRefOrGetter, toValue } from "vue";

interface ScrollSnapshot {
  window: number;
  containers: number[];
}

interface UseRecipeScrollRestoreOptions {
  /** The sessionStorage key for the current recipe and page mode. The history entry is added to it. */
  storageKey: MaybeRefOrGetter<string>;
  /** Elements that scroll on their own, such as the cook mode columns. */
  containers?: () => (HTMLElement | null | undefined)[];
}

/** The number of animation frames to wait for the page to become tall enough to scroll to the saved position. */
const MAX_RESTORE_FRAMES = 60;

let hasRestoredLandingPage = false;
let lastPopstatePath: string | null = null;

if (typeof window !== "undefined") {
  // Back and forward both fire popstate, after the URL changed and before the router renders the page
  window.addEventListener("popstate", () => {
    lastPopstatePath = window.location.pathname;
  });
}

/** For tests only. */
export function resetRecipeScrollRestore() {
  hasRestoredLandingPage = false;
  lastPopstatePath = null;
}

/**
 * Tells if the current route is the URL that the browser loaded the document with.
 *
 * Mobile browsers unload pages in the background and load them again when the user comes back.
 * The page then starts on that URL, and Mealie renders the recipe only after it loads, so the
 * browser cannot restore the scroll position itself.
 */
function isLandingPage() {
  const entry = performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined;
  if (!entry) {
    return false;
  }

  const landingUrl = new URL(entry.name);
  return landingUrl.pathname === window.location.pathname;
}

/** Tells if the user came to this page with the browser back or forward button. Each call uses up the answer. */
function takeHistoryReturn() {
  const isReturn = lastPopstatePath === window.location.pathname;
  lastPopstatePath = null;
  return isReturn;
}

/**
 * Identifies the current browser history entry. Vue Router keeps its index in `history.state`.
 * The index stays the same when the page loads again, and when the router replaces the URL.
 */
function historyEntry() {
  const position = window.history.state?.position;
  return typeof position === "number" ? position : 0;
}

function readSnapshot(key: string): ScrollSnapshot | null {
  try {
    const raw = sessionStorage.getItem(key);
    return raw ? JSON.parse(raw) as ScrollSnapshot : null;
  }
  catch {
    return null;
  }
}

function maxScroll(target: HTMLElement | Window) {
  if (target === window) {
    return document.documentElement.scrollHeight - window.innerHeight;
  }
  const el = target as HTMLElement;
  return el.scrollHeight - el.clientHeight;
}

function scrollTarget(target: HTMLElement | Window, top: number) {
  if (target === window) {
    window.scrollTo({ top, behavior: "instant" });
  }
  else {
    (target as HTMLElement).scrollTop = top;
  }
}

/**
 * Keeps the scroll position of a recipe page in sessionStorage and puts it back when the
 * browser loads the page again, for example after the tab was in the background.
 */
export function useRecipeScrollRestore({ storageKey, containers = () => [] }: UseRecipeScrollRestoreOptions) {
  // The page is short until the recipe renders, so positions from before that are not real
  let isReady = false;

  // Read once, because the browser changes history.state and the URL before this page goes away
  const entry = historyEntry();
  const entryKey = () => `${toValue(storageKey)}:${entry}`;
  const pagePath = window.location.pathname;

  function save() {
    // The router scrolls to the top for the next page while this page is still mounted
    if (!isReady || window.location.pathname !== pagePath) {
      return;
    }

    const snapshot: ScrollSnapshot = {
      window: window.scrollY,
      containers: containers().map(el => el?.scrollTop ?? 0),
    };

    try {
      sessionStorage.setItem(entryKey(), JSON.stringify(snapshot));
    }
    catch {
      // sessionStorage is full or not available, so the position is not kept
    }
  }

  const throttledSave = useThrottleFn(save, 250, true);

  /** Scrolls each target when the page is tall enough, or stops after `MAX_RESTORE_FRAMES`. */
  function restore(snapshot: ScrollSnapshot): Promise<void> {
    const targets: [HTMLElement | Window, number][] = [[window, snapshot.window]];
    containers().forEach((el, index) => {
      const top = snapshot.containers[index];
      if (el && top) {
        targets.push([el, top]);
      }
    });

    let pending = targets.filter(([, top]) => top > 0);
    let frames = 0;

    return new Promise((resolve) => {
      function step() {
        pending = pending.filter(([target, top]) => {
          const reachable = maxScroll(target) >= top;
          if (reachable || frames >= MAX_RESTORE_FRAMES) {
            scrollTarget(target, top);
            return false;
          }
          return true;
        });

        frames += 1;
        if (pending.length === 0) {
          resolve();
          return;
        }
        requestAnimationFrame(step);
      }

      step();
    });
  }

  /**
   * Puts back the saved position when the browser loaded the page again, or when the user came
   * back with the back or forward button. A normal link to the recipe starts at the top.
   */
  async function restoreIfReturning() {
    const isReload = !hasRestoredLandingPage && isLandingPage();
    hasRestoredLandingPage = true;
    const isReturn = takeHistoryReturn() || isReload;

    try {
      if (!isReturn) {
        // A new history entry can reuse the index of an entry that the browser dropped
        sessionStorage.removeItem(entryKey());
        return;
      }

      const snapshot = readSnapshot(entryKey());
      if (snapshot) {
        await nextTick();
        await restore(snapshot);
      }
    }
    finally {
      isReady = true;
    }
  }

  onMounted(() => {
    useEventListener(window, "scroll", throttledSave, { passive: true });
    useEventListener(document, "visibilitychange", () => {
      if (document.visibilityState === "hidden") {
        save();
      }
    });
    useEventListener(window, "pagehide", save);
    for (const el of containers()) {
      if (el) {
        useEventListener(el, "scroll", throttledSave, { passive: true });
      }
    }
  });

  return {
    restoreIfReturning,
    save,
  };
}
