import { defineConfig } from "vite";
import { sveltekit } from "@sveltejs/kit/vite";
// @ts-expect-error type error without @types/node package
import process from "node:process";
// @ts-expect-error type error without @types/node package
import { readFileSync } from "node:fs";

/* The app's version, from package.json (tools/bump-version.py and the build window keep it right), for Settings. */
const version = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")).version;
const host = process.env.TAURI_DEV_HOST;

// https://vite.dev/config/
export default defineConfig(() => ({
  plugins: [sveltekit()],
  define: { __APP_VERSION__: JSON.stringify(version) },
  resolve: {
    // fuwa-core (next to this app) uses these too: always this app's copy, so there is one Svelte and one Tauri.
    dedupe: ["svelte", "@tauri-apps/api", "@tauri-apps/plugin-notification", "@tauri-apps/plugin-haptics", "@tauri-apps/plugin-clipboard-manager", "@tauri-apps/plugin-dialog"],
  },

  // `npm test` runs the files named *.test.ts with Vitest, in a simulated browser.
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.ts"],
  },

  // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
  //
  // 1. prevent Vite from obscuring rust errors
  clearScreen: false,
  // 2. tauri expects a fixed port, fail if that port is not available
  server: {
    port: 1460,
    strictPort: true,
    host: host || "127.0.0.1",
    fs: { allow: ["..", "../../fuwa-core"] },
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1461,
        }
      : undefined,
    watch: {
      // 3. tell Vite to ignore watching `src-tauri`
      ignored: ["**/src-tauri/**"],
    },
  },
}));
