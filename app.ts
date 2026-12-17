import { Meter, csv, json, hex, type Entry } from "./midi.js";
import { chart, get, changeLabels, formatRate } from "./chart.js";

const icons: Record<string, string> = {
  reset: "M3 11a9 9 0 1 1 2 7M3 4v7h7",
  plug: "M9 3v5m6-5v5M5 8h14M7 8v4a5 5 0 0 0 10 0V8m-5 9v5",
  bars: "M4 20V12m5 8V5m6 15V9m5 11V3",
  steps: "M2 19h6v-7h8V5h6",
  pulse: "M2 12h5l3-9 4 18 3-9h5",
  info: "M12 11v5m0-9v.3M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0",
  list: "M4 6h1m4 0h11M4 12h1m4 0h11M4 18h1m4 0h11",
  pause: "M8 5v14m8-14v14",
  copy: "M9 9h11v12H9zM5 15H3V3h11v2",
  download: "M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5",
  trash: "M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15",
};
for (const el of document.querySelectorAll<HTMLElement>("[data-icon]")) {
  el.insertAdjacentHTML(
    "afterbegin",
    '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="' +
      icons[el.dataset.icon!] +
      '"/></svg>',
  );
}
const keys = get("#keyboard");
let white = 0;
for (let n = 21; n <= 108; n++) {
  const key = document.createElement("i");
  if ([1, 3, 6, 8, 10].includes(n % 12)) {
    key.className = "black";
    key.style.left = (white * 100) / 52 + "%";
  } else white++;
  keys.append(key);
}
const meter = new Meter();
let origin = performance.now(),
  dirty = true;
let rows: Entry[] = [],
  filtered: Entry[] = [];
const filter = get<HTMLSelectElement>("#filter");
const kinds = new Set<string>();
let paused = false,
  pageStart = 0;
function measurement(id: string) {
  const events: Entry[] = [];
  const scheduleChart = chart(id, events);
  let min = Infinity,
    max = -Infinity;
  const values = new Set<number>();
  const rate = id === "speed";
  const stats = get("#" + id).querySelectorAll("b");
  function add(e: Entry) {
    events.push(e);
    scheduleChart();
    const value = rate ? e.velocity! : e.data2;
    if (!rate || value < 0) min = Math.min(min, value);
    if (!rate || value > 0) max = Math.max(max, value);
    if (id === "position") values.add(value);
  }
  function reset() {
    events.length = 0;
    scheduleChart();
    min = Infinity;
    max = -Infinity;
    values.clear();
    if (rate) meter.reset();
    dirty = true;
  }
  get("#" + id + " button").onclick = reset;
  function render() {
    const e = events.at(-1);
    const fmt = (v?: number) =>
      v === undefined || !Number.isFinite(v)
        ? "—"
        : rate
          ? formatRate(v)
          : String(v);
    const reading = get("#" + id + " strong");
    if (rate) {
      const change = e && changeLabels(e);
      reading.textContent = change?.delta ?? "—";
      reading.classList.toggle("decreasing", (e?.delta ?? 0) < 0);
      get("#interval").textContent = change?.interval ?? "";
      get("#rate").textContent = change?.detail ?? "CC units per second";
    } else reading.textContent = fmt(e?.data2);
    stats[0].textContent = fmt(rate ? max : min);
    stats[1].textContent = fmt(rate ? min : max);
    if (id === "notes") {
      stats[2].textContent = String(events.length);
      get("#pitch").textContent = e ? e.note + " · " + e.number : "No note yet";
      keys.querySelector(".active")?.classList.remove("active");
      if (e) keys.children[e.number! - 21]?.classList.add("active");
    } else if (!rate) {
      get("#fill").style.width = ((e?.data2 ?? 0) * 100) / 127 + "%";
      get("#count").textContent = String(values.size);
      get("#unique").textContent =
        [...values].sort((a, b) => a - b).join(", ") || "—";
    }
  }
  return { add, render, reset };
}
const notes = measurement("notes"),
  position = measurement("position"),
  speed = measurement("speed");
function receive(event: MIDIMessageEvent) {
  const device = event.currentTarget as MIDIInput;
  if (!event.data?.length || event.timeStamp < origin) return;
  const e = meter.receive(
    device.id,
    device.name || device.id,
    event.timeStamp - origin,
    event.data,
  );
  rows.push(e);
  if (!kinds.has(e.type)) {
    kinds.add(e.type);
    filter.add(new Option(e.type, e.type));
  }
  if (!filter.value || e.type === filter.value) filtered.push(e);
  if (e.type === "Note on") notes.add(e);
  if (e.type === "Control change" && e.number === 64) {
    position.add(e);
    if (e.velocity !== null) speed.add(e);
  }
  dirty = true;
}
const scrollBox = get("#scroll"),
  body = get("tbody");
const size = 100;
let displayed: Entry[] = [];
function table() {
  const start = paused ? pageStart : Math.max(0, filtered.length - size);
  const visible = filtered.slice(start, start + size);
  if (displayed.length === visible.length && displayed[0] === visible[0])
    return;
  displayed = visible;
  const fragment = document.createDocumentFragment();
  for (const e of visible) {
    const tr = document.createElement("tr");
    for (const v of [
      e.timeMs.toFixed(3),
      e.device,
      e.channel,
      e.type,
      e.note,
      e.number,
      e.data1,
      e.data2,
      hex(e.bytes),
      e.delta,
      e.dtMs?.toFixed(3),
      e.velocity?.toString(),
    ]) {
      tr.insertCell().textContent = String(v ?? "—");
    }
    fragment.append(tr);
  }
  body.replaceChildren(fragment);
  get("#empty").hidden = !!visible.length;
  get("#pages span").textContent = start + 1 + "–" + (start + visible.length);
  if (!paused) scrollBox.scrollTop = scrollBox.scrollHeight;
}
function pause(value: boolean) {
  paused = value;
  pageStart = Math.max(0, filtered.length - size);
  get("#pause").lastChild!.textContent = paused
    ? "Resume scrolling"
    : "Pause scrolling";
  get("#pause svg").style.display = paused ? "none" : "";
  get("#pages").hidden = !paused || filtered.length <= size;
  if (!paused) scrollBox.scrollTop = scrollBox.scrollHeight;
  else table();
  dirty = true;
}
get("#older").onclick = () => {
  pageStart = Math.max(0, pageStart - size);
  table();
};
get("#newer").onclick = () => {
  pageStart = Math.min(Math.max(0, filtered.length - size), pageStart + size);
  table();
};
get("#pause").onclick = () => pause(!paused);
filter.onchange = () => {
  filtered = rows.filter((e) => !filter.value || e.type === filter.value);
  pause(paused);
};
function clearLog() {
  rows = [];
  filtered = [];
  kinds.clear();
  filter.length = 1;
  pause(false);
}
get("#clear").onclick = clearLog;
get("#clear").title =
  "Clear log and exports only. Keep measurements and timing.";
get("#all").onclick = () => {
  origin = performance.now();
  notes.reset();
  position.reset();
  speed.reset();
  clearLog();
};
get("#copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText(csv(filtered));
    get("#copy").lastChild!.textContent = "Copied";
  } catch {
    get("#copy").lastChild!.textContent = "Copy failed";
  }
  setTimeout(
    () => (get("#copy").lastChild!.textContent = "Copy filtered"),
    1800,
  );
};
for (const ext of ["csv", "json"])
  get("#" + ext).onclick = () => {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob([ext === "csv" ? csv(rows) : json(rows)], {
        type: ext === "csv" ? "text/csv" : "application/json",
      }),
    );
    link.download = "midi-lab." + ext;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  };
pause(false);
function render() {
  if (!dirty) return;
  notes.render();
  position.render();
  speed.render();
  get("#total").textContent = String(rows.length);
  get("#pages").hidden = !paused || filtered.length <= size;
  if (!paused) table();
  dirty = false;
}
render();
setInterval(render, 100);

const devices = get<HTMLSelectElement>("#devices"),
  connect = get<HTMLButtonElement>("#connect");
const status = get("#status"),
  error = get("#error");
let access: MIDIAccess | undefined,
  input: MIDIInput | undefined,
  preferred = "";
let requesting = false;
let attempt = 0;

function showStatus(message: string, action = "", hint = "") {
  status.textContent = message;
  status.classList.toggle("live", message === "Connected");
  error.textContent = hint;
  connect.hidden = !action;
  if (action) connect.lastChild!.textContent = action;
}

function detach() {
  attempt++;
  if (!input) return;
  input.onmidimessage = null;
  meter.disconnect(input.id);
  input = undefined;
}

async function refresh() {
  if (!access) return;
  const available = Array.from(access.inputs.values()).filter(
    (d) => d.state === "connected",
  );
  const next = available.find((d) => d.id === preferred) ?? available[0];
  devices.replaceChildren(
    ...available.map((d) => new Option(d.name || d.id, d.id)),
  );
  devices.hidden = !next;
  if (!next) {
    detach();
    showStatus(
      "Waiting for MIDI input",
      "Rescan",
      "Connect your piano. MIDI Lab will start listening when it appears.",
    );
    return;
  }
  devices.value = next.id;
  if (input === next) return;
  detach();
  const current = attempt;
  input = next;
  if (!preferred) preferred = next.id;
  showStatus("Opening MIDI input…");
  try {
    await next.open();
    if (current !== attempt) return;
    next.onmidimessage = receive;
    showStatus("Connected");
  } catch {
    if (current !== attempt) return;
    detach();
    showStatus(
      "Input unavailable",
      "Retry",
      "Could not open this MIDI input. Check the connection and try again.",
    );
  }
}

devices.onchange = () => {
  preferred = devices.value;
  refresh();
};

function releaseAccess() {
  if (access) access.onstatechange = null;
  access = undefined;
  detach();
  devices.hidden = true;
  devices.replaceChildren();
}

function blocked() {
  showStatus(
    "MIDI access blocked",
    "Retry",
    "Allow MIDI in this site’s browser permissions, then retry.",
  );
}

async function begin() {
  if (requesting) return;
  releaseAccess();
  requesting = true;
  const current = attempt;
  showStatus("Requesting MIDI access…");
  try {
    // Keep the permission request directly in the click handler's call stack.
    const granted = await navigator.requestMIDIAccess();
    if (current !== attempt) return;
    requesting = false;
    access = granted;
    access.onstatechange = refresh;
    refresh();
  } catch (reason) {
    if (current !== attempt) return;
    if (
      reason instanceof DOMException &&
      ["NotAllowedError", "SecurityError"].includes(reason.name)
    ) {
      blocked();
    } else {
      showStatus(
        "MIDI unavailable",
        "Retry",
        "Could not start MIDI. Check your browser’s MIDI support and device connection.",
      );
    }
  } finally {
    if (current === attempt) requesting = false;
  }
}
connect.onclick = begin;
if (!isSecureContext || !navigator.requestMIDIAccess) {
  showStatus(
    "Unavailable",
    "",
    isSecureContext
      ? "Web MIDI is unavailable in this browser. Try a browser with Web MIDI support, such as Chrome."
      : "Open MIDI Lab over HTTPS or localhost to use MIDI.",
  );
} else {
  navigator.permissions
    ?.query({ name: "midi" as PermissionName })
    .then((permission) => {
      function syncPermission() {
        if (permission.state === "granted") {
          if (!access && !requesting) begin();
        } else {
          requesting = false;
          releaseAccess();
          if (permission.state === "denied") blocked();
          else showStatus("Disconnected", "Connect MIDI");
        }
      }
      permission.onchange = syncPermission;
      if (!access && !requesting) syncPermission();
    })
    .catch(() => {
      // Browsers without MIDI permission queries still support manual connection.
    });
}
