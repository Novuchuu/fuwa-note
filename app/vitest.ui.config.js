/* Tests that put a piece of the page on screen (in a simulated browser) and use it: npm test runs them too. */
import { defineConfig } from "vite";
import { sveltekit } from "@sveltejs/kit/vite";
export default defineConfig({
  plugins: [sveltekit()],
  resolve: { conditions: ["browser"] },
  test: { environment: "jsdom", include: ["src/uitests/*.uitest.ts"] },
});
