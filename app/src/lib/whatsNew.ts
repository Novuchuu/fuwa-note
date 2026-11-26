/**
 * "What's new", shown once on each device the first time the app opens after an update (WhatsNew.svelte), the same
 * way as in Fuwa Focus. Newest version first. Add an entry when a release has something worth knowing; keep each
 * to a title and one short sentence.
 */
export interface NewsItem {
  icon: string;
  title: string;
  text: string;
}

export const NEWS: { v: string; items: NewsItem[] }[] = [
  {
    v: '0.2.0',
    items: [
      { icon: '📋', title: 'Select the whole page', text: 'Select all now takes in every line of the day.' },
      { icon: '📱', title: 'Phone to phone', text: 'Two phones can pair and sync now: ⚙ → Pair a device → Show a code.' }
    ]
  }
];

/** The newest version that has notes. */
export const NEWS_VERSION = NEWS[0].v;
