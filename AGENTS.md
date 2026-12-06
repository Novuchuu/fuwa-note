# Fuwa Note

One soft page of notes a day. Local-first: a SvelteKit page in a Tauri 2 shell, on Windows and Android. Notes stay on the device. Do not add network use.

## New screens

- Use the theme tokens and classes already in `app/src/app.css`. The tokens are `--bg`, `--ink`, `--ink-soft`, `--accent`, `--accent-ink`, `--accent-soft`, `--sheet`, `--card`, `--seg`, `--seg-on`, `--rule`, `--dim`, `--tile`, `--mark`, `--display` and `--body`. The shared classes are `.btn`, `.btn.go`, `.btn.quiet`, `.lnk`, `.ask` and `.sr`. Do not add a new palette.
- Give each component its own class names. A class used in one component is not reused in another.
- Do not leave text unstyled. Set the font, the size and the colour from those tokens.
- Check the layout at 412px wide.

## Checks

From `app/`, `npm run check` runs svelte-check with `--fail-on-warnings`. A warning fails the check. `npm run verify` runs that check, then the tests, then the build.
