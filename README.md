# rzero

A small to-do app for the RZero method. Read [METHOD.md](METHOD.md) for the rules the app follows.

- Static web app. Works offline after the first load. No server, no account, no tracking.
- All data stays in your browser (IndexedDB). It is an append-only log of events; each day's list is computed from it.
- Add it to the iPhone Home Screen from Safari to use it like an app.

## Backup and sync by hand

- **Export** downloads the whole log as `rzero-<device>-<day>.jsonl`.
- **Import** reads a `.jsonl` file and adds the events you do not have yet. Use it to move your list between phone and PCs.

## Build

Needs only Docker. Nothing is installed on your machine.

```
powershell -File build.ps1
```

This compiles the TypeScript, runs the tests, and replaces `docs/` (the GitHub Pages output, committed).

See [CLAUDE.md](CLAUDE.md) for the architecture.

## License

MIT
