# MIDI Lab

A browser MIDI monitor for pianists. Connect a MIDI input, open the site in a Web MIDI browser such as Chrome over HTTPS or localhost, and choose **Connect**. Allow MIDI access when prompted. If access was blocked, change the site's MIDI permission and reconnect.

MIDI Lab listens to one input at a time. It selects the first available input automatically and switches back to the selected device when it returns. Device switches and disconnections break the pedal calculation history. No MIDI output, audio, telemetry, external fonts or persistent storage are used. Reloading or closing the page loses the session. Export first if you need a copy.

## Measurements

- **Note velocity** shows the last 48 positive-velocity note-ons, one bar per message. The keyboard marks the latest note within A0–C8. Middle C is C4 (60). Note-on with velocity zero appears as note-off in the log with its original bytes.
- **Sustain pedal position** shows raw CC64 observations. The line steps between readings. The list includes every distinct value since reset.
- **Calculated pedal velocity** uses the position difference divided by elapsed seconds between consecutive CC64 messages on the same input and channel. It uses MIDI event timestamps. A first observation or nonpositive interval produces no rate. Repeated positions over positive intervals produce zero. A missing rate leaves the last calculation displayed. Silence produces no measurements. Positive and negative extrema exclude zero. Hardware resolution and reporting frequency affect the result.

Pedal charts show a rolling 5, 10 or 30 seconds. Hover over a point to hold the view for inspection. Click to cycle nearby observations. Chart windows do not affect statistics. The display rounds some numbers. Exports retain the calculated numeric precision.

Each **Reset** clears only its panel's readings, chart and statistics. Velocity reset also forgets the previous CC64 on every channel, so the next observation establishes a baseline. The log retains earlier calculations. **Reset all** clears all panels and the log and restarts elapsed time without disconnecting.

## Event log

Elapsed milliseconds start at page initialization or Reset all. The log follows the newest 100 events. Pause scrolling to inspect a page and use Older or Newer to navigate. Capture continues while paused. Copy filtered copies all matching rows as CSV. CSV and JSON downloads include every logged event in arrival order regardless of filters or pagination. **Clear** removes log and export history only, keeping measurements, calculation baselines and elapsed time.

Channels are numbered 1–16. Data 1 and Data 2 are the bytes after the status byte. Bytes include status and are hexadecimal in CSV and decimal arrays in JSON. Missing fields are blank in CSV and null in JSON. CSV prefixes potentially formula-like device strings with an apostrophe. Long sessions use increasing browser memory.

## Development and deployment

Use Node.js 22, npm and Python 3 (for the local static server).

```sh
npm ci
npm test
npm run dev
```

Open [localhost:8000](http://localhost:8000). Restart the command after editing. Tests use synthetic messages in test.mjs only. TypeScript is the only project dependency and runs at build time.

Run `npm run build` to produce the static site in `dist/`. All asset and module paths are relative. For GitHub Pages, choose **Settings → Pages → Source → GitHub Actions**. The Pages workflow builds, tests and publishes on pushes to main or manual dispatch.

MIT licensed.
