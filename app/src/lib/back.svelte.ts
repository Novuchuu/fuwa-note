/*
 * The phone's back gesture closes whatever is open on top (a picture, a sheet, a question) instead of leaving
 * the app. Each open layer adds a browser history entry; going back closes the top one.
 */

const stack: { close: () => void }[] = [];
let ignore = 0;

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    if (ignore > 0) {
      ignore--;
      return;
    }
    stack.pop()?.close();
  });
}

/** A layer opened. `close` runs if the back gesture closes it. Returns what to call when it closes by itself. */
export function opened(close: () => void): () => void {
  const entry = { close };
  stack.push(entry);
  try {
    history.pushState({ fuwaLayer: stack.length }, '');
  } catch {
    /* no history here (tests): closing still works */
  }
  return () => {
    const i = stack.indexOf(entry);
    if (i < 0) return;
    stack.splice(i, 1);
    ignore++;
    try {
      history.back();
    } catch {
      ignore--;
    }
  };
}
