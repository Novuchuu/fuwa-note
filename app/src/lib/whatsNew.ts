/**
 * "What's new", shown once on each device the first time the app opens after an update (WhatsNew.svelte), the same
 * way as in Fuwa Focus. Newest version first. Add an entry when a release has something worth knowing; keep each
 * to a title and one short sentence. Only the newest entry is shown, so 0.3.1 and 0.3.2 repeat 0.3.0's (they came out
 * the same day; most devices go straight from 0.2.0).
 */
export interface NewsItem {
  icon: string;
  title: string;
  text: string;
}

export const NEWS: { v: string; items: NewsItem[] }[] = [
  {
    v: '0.3.2',
    items: [
      { icon: '🏠', title: 'Widgets', text: "Today's page, Pinned and Quick write, for your home screen." },
      { icon: '📌', title: 'Pin a line', text: 'Tap the pin, or swipe a line left. Swipe right to see them all.' },
      { icon: '💾', title: 'Backup', text: 'Settings → Backup keeps every note and photo in one file.' },
      { icon: '📝', title: 'Export as text', text: 'Settings → Export as text, as Markdown or plain text.' },
      { icon: '🔔', title: 'Updates', text: 'A paired device with a newer Fuwa Note tells you, and can send it over.' }
    ]
  },
  {
    v: '0.3.1',
    items: [
      { icon: '📌', title: 'Pin a line', text: 'Tap the pin, or swipe a line left. Swipe right to see them all.' },
      { icon: '💾', title: 'Backup', text: 'Settings → Backup keeps every note and photo in one file.' },
      { icon: '📝', title: 'Export as text', text: 'Settings → Export as text, as Markdown or plain text.' },
      { icon: '🔔', title: 'Updates', text: 'A paired device with a newer Fuwa Note tells you, and can send it over.' }
    ]
  },
  {
    v: '0.3.0',
    items: [
      { icon: '📌', title: 'Pin a line', text: 'Tap the pin, or swipe a line right. Swipe left to see them all.' },
      { icon: '💾', title: 'Backup', text: 'Settings → Backup keeps every note and photo in one file.' },
      { icon: '📝', title: 'Export as text', text: 'Settings → Export as text, as Markdown or plain text.' },
      { icon: '🔔', title: 'Updates', text: 'A paired device with a newer Fuwa Note tells you, and can send it over.' }
    ]
  },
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
