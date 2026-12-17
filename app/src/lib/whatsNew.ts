/**
 * "What's new", shown once on each device the first time the app opens after an update (WhatsNew.svelte), the same
 * way as in Fuwa Focus. Newest version first. Add an entry when a release has something worth knowing; keep each
 * to a title and one short sentence. Only the newest entry is shown.
 */
export interface NewsItem {
  icon: string;
  title: string;
  text: string;
}

export const NEWS: { v: string; items: NewsItem[] }[] = [
  {
    v: '0.4.7',
    items: [
      {
        icon: '📶',
        title: 'Wi-Fi pairing',
        text: 'Try the QR code or six digits again. If your device stays hidden, enter its local address along with the code.'
      }
    ]
  },
  {
    v: '0.4.6',
    items: [
      { icon: '🛠️', title: 'Away folder and Google Drive', text: 'The away folder now writes to Google Drive on Android, and if it can’t, Sync shows the real reason.' },
    ]
  },
  {
    v: '0.4.5',
    items: [
      { icon: '🛠️', title: 'Away folder crash fixed', text: 'On Android, a problem with the away folder could close the app shortly after opening. It stays open now.' },
    ]
  },
  {
    v: '0.4.4',
    items: [
      { icon: '☁️', title: 'Away folder syncs', text: 'The away folder now writes after every save and every few minutes. Pick your Drive Fuwa folder once and each app uses its own subfolder. Both devices need the same key code.' },
    ]
  },
  {
    v: '0.4.3',
    items: [
      { icon: '☁️', title: 'Away folder', text: 'Optional: sync through a folder you pick, like Google Drive. Everything is encrypted before it leaves your device. Use the key code to add a new device.' },
    ]
  },
  {
    v: '0.4.2',
    items: [
      { icon: '🏠', title: 'Fuwa Hub', text: 'Fuwa Hub on your PC can add a line to today. It stays on your devices.' }
    ]
  },
  {
    v: '0.4.1',
    items: [
      { icon: '🤝', title: 'Quiet sync', text: 'Paired devices sync by themselves when they can see each other. No notification, and nothing is uploaded.' },
      { icon: '✎', title: 'Several devices', text: 'A clock set wrong can no longer hide an edit, and a delete stays deleted.' },
      { icon: '🌙', title: 'Background sync', text: 'Off until you turn it on. On a PC it can sync while Fuwa Note is closed, still with no notification.' },
      { icon: '🧳', title: 'Away from home', text: 'Optional, and off. An encrypted file in a folder you choose. Pictures still move directly.' },
      { icon: '📒', title: 'Sync page', text: 'A short history stays on this device. You can undo a large sync, and remove a lost device.' },
      { icon: '📱', title: 'Clear of the status bar', text: 'On Android, the page sits below the status bar and above the gesture bar.' },
      { icon: '🔒', title: 'Checked updates', text: 'An update from your phone, or a downloaded release, is checked before it is kept.' },
      { icon: '🧪', title: 'On this computer', text: 'An optional local connection for tools here. It stays off, and it never leaves this computer.' }
    ]
  },
  {
    v: '0.4.0',
    items: [
      { icon: '🤝', title: 'Quiet sync', text: 'Paired devices sync by themselves. No notification, and nothing is uploaded.' },
      { icon: '🌙', title: 'Background sync', text: 'Off until you turn it on. It stays on your own Wi-Fi, with no notification.' },
      { icon: '🧳', title: 'Away from home', text: 'Optional, and off. An encrypted file in a folder you choose. Pictures still move directly.' },
      { icon: '✎', title: 'Several devices', text: 'A wrong clock can no longer hide an edit. A delete stays deleted.' }
    ]
  },
  {
    v: '0.3.4',
    items: [
      { icon: '📱', title: 'Clear of the status bar', text: 'On Android, the page sits below the status bar and above the gesture bar.' }
    ]
  },
  {
    v: '0.3.3',
    items: [
      { icon: '🩹', title: 'Opens again', text: 'Fuwa Note no longer closes the moment it launches on Android.' }
    ]
  },
  {
    v: '0.3.2',
    items: [
      { icon: '🏠', title: 'Widgets', text: "Today's page, Pinned and Quick write, for your home screen." },
      { icon: '📌', title: 'Unpin', text: 'On the Pinned page, swipe a pin left to unpin it.' },
      { icon: '📋', title: 'Select the pins', text: 'Select all on the Pinned page takes the pins, not the day underneath.' },
      { icon: '💾', title: 'Shared saving', text: 'Saving and syncing now use the same shared code as the other Fuwa apps.' }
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
