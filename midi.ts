const types = [
  "Note off",
  "Note on",
  "Poly pressure",
  "Control change",
  "Program change",
  "Channel pressure",
  "Pitch bend",
];
const system = [
  "SysEx",
  "Time code",
  "Song position",
  "Song select",
  "Reserved",
  "Reserved",
  "Tune request",
  "End SysEx",
  "Clock",
  "Reserved",
  "Start",
  "Continue",
  "Stop",
  "Reserved",
  "Active sensing",
  "System reset",
];
export function nameOf(n: number) {
  return (
    "C C♯ D D♯ E F F♯ G G♯ A A♯ B".split(" ")[n % 12] + (Math.floor(n / 12) - 1)
  );
}
export function parse(data: ArrayLike<number>) {
  const bytes = Array.from(data);
  const [status, a, b] = bytes;
  const kind = status >> 4;
  const channel = kind === 15 ? null : (status & 15) + 1;
  const type =
    kind === 15
      ? system[status & 15]
      : kind === 9 && b === 0
        ? types[0]
        : types[kind - 8];
  return {
    channel,
    type,
    note: kind <= 10 ? nameOf(a) : null,
    number: kind <= 11 ? a : null,
    data1: a ?? null,
    data2: b ?? null,
    bytes,
  };
}
export class Meter {
  previous = new Map<string, Map<number, { time: number; value: number }>>();
  disconnect(id: string) {
    this.previous.delete(id);
  }
  reset() {
    this.previous.clear();
  }
  receive(
    deviceId: string,
    device: string,
    timeMs: number,
    data: ArrayLike<number>,
  ) {
    const message = parse(data);
    let delta: number | null = null,
      dtMs: number | null = null,
      velocity: number | null = null;
    if (message.type === "Control change" && message.number === 64) {
      const channel = message.channel!;
      const value = message.data2;
      if (!this.previous.has(deviceId)) this.previous.set(deviceId, new Map());
      const channels = this.previous.get(deviceId)!;
      const last = channels.get(channel);
      if (last) {
        delta = value - last.value;
        dtMs = timeMs - last.time;
        if (dtMs > 0) velocity = (delta * 1000) / dtMs;
      }
      channels.set(channel, { time: timeMs, value });
    }
    return { timeMs, deviceId, device, ...message, delta, dtMs, velocity };
  }
}
export type Entry = ReturnType<Meter["receive"]>;
export const fields = [
  "timeMs",
  "deviceId",
  "device",
  "channel",
  "type",
  "note",
  "number",
  "data1",
  "data2",
  "bytes",
  "delta",
  "dtMs",
  "velocity",
] as const;
export function csv(rows: Entry[]) {
  return [
    fields.join(","),
    ...rows.map((row) =>
      fields
        .map((k) => {
          const v = row[k];
          if (typeof v === "number" || v === null) return v ?? "";
          let s = Array.isArray(v) ? hex(v) : v;
          if (/^[\s]*[=+@-]/.test(s)) s = "'" + s;
          return '"' + s.replaceAll('"', '""') + '"';
        })
        .join(","),
    ),
  ].join("\r\n");
}
export const hex = (bytes: number[]) =>
  bytes
    .map((b) => b.toString(16).padStart(2, "0"))
    .join(" ")
    .toUpperCase();
export const json = (rows: Entry[]) => JSON.stringify(rows, null, 2);
