// Tauri's build script refuses to compile until binaries/fuwa-syncd-<triple> exists.
// The helper build runs that script, so an empty file has to be there first.
// stage-syncd.mjs then replaces the host file with the real binary.
// Android only needs the path to exist. The helper itself is the Windows sidecar.
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const destDir = join('src-tauri', 'binaries');
mkdirSync(destDir, { recursive: true });

function place(name) {
  const dest = join(destDir, name);
  if (!existsSync(dest)) writeFileSync(dest, '');
}

const host = execSync('rustc -vV', { encoding: 'utf8' }).match(/host: (\S+)/)[1];
const ext = host.includes('windows') ? '.exe' : '';
place(`fuwa-syncd-${host}${ext}`);

for (const triple of ['aarch64-linux-android', 'armv7-linux-androideabi', 'x86_64-linux-android', 'i686-linux-android']) {
  place(`fuwa-syncd-${triple}`);
}
