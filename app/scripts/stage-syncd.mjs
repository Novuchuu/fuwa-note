import { execSync } from 'node:child_process';
import { copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const host = execSync('rustc -vV', { encoding: 'utf8' }).match(/host: (\S+)/)[1];
const ext = host.includes('windows') ? '.exe' : '';
const targetDir = process.env.CARGO_TARGET_DIR || join('src-tauri', 'target');
const src = join(targetDir, 'release', `fuwa-syncd${ext}`);
const destDir = join('src-tauri', 'binaries');
mkdirSync(destDir, { recursive: true });
copyFileSync(src, join(destDir, `fuwa-syncd-${host}${ext}`));
