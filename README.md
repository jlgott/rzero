# rzero

A small to-do app for the RZero method. Read [METHOD.md](METHOD.md) for the rules the app follows.

- Static web app. Works offline after the first load. No account, no tracking, no server of its own.
- Your data stays in your browser (IndexedDB). It is an append-only log of events; each day's list is computed from it. Nothing is ever deleted.
- Optional: sync between your devices through a private GitHub repo that you own.
- Add it to the iPhone Home Screen from Safari to use it like an app.

This repo holds only the program. It never holds tasks, tokens or the name of anybody's data repo.

## Use your own copy

Fork this repo and turn on GitHub Pages for the `docs/` folder of `main`. Your copy is then at `https://<you>.github.io/<repo>/`.

Use a copy that you control. The app keeps your token in the browser, so the site that serves the app must be one you trust.

## Sync between devices

Sync is off until you set it up. Each device writes only new files; no file is ever changed or deleted.

1. Make a new **private** GitHub repo for the data, for example `rzero-data`. Leave it empty.
2. Make a fine-grained personal access token (GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens):
   - Repository access: only that data repo.
   - Repository permissions: **Contents → Read and write**. GitHub sets it to Read-only when you add it; change the dropdown.
3. On each device, open the app, tap `○`, tap `sync`, and enter the pairing code: `<you>/<data-repo> <token>` (one space between them).

After that the app syncs by itself: when it opens, a few seconds after a change, and when the network comes back. Tap `sync` to do it at once.

Things to know:

- The files in the data repo are plain text (`log/<device>/<from>-<to>.jsonl`). Anybody who can read that repo can read your tasks. Keep it private.
- The token is stored in the browser of each device (localStorage). To remove it, clear the site data for the app.
- All GitHub Pages sites under one user name share browser storage. Do not serve code you do not trust from the same name, or use a custom domain for the app.
- If two devices change the same task before they sync, the later change (by the event counter) is the one shown. Both changes stay in the log.
- If the token ends or is replaced, the app says so. Enter the pairing code again with the new token; nothing is lost.

## Backup and sync by hand

- **Export** downloads the whole log as `rzero-<device>-<day>.jsonl`.
- **Import** reads a `.jsonl` file and adds the events you do not have yet.

## Build and test

Needs only Docker. Nothing is installed on your machine.

```
powershell -File build.ps1
```

This compiles the TypeScript, runs the unit tests, and replaces `docs/` (the GitHub Pages output, committed).

```
powershell -File e2e/run.ps1
```

This runs the app in headless browsers (WebKit at phone size, Chromium at PC size) with two "devices" and a stand-in for GitHub, and saves screenshots to `e2e/shots/`.

See [CLAUDE.md](CLAUDE.md) for the architecture.

## License

MIT. The app is offered as it is, with no warranty.
