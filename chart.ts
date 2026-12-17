import type { Entry } from "./midi.js";

export const get = <T extends HTMLElement = HTMLElement>(s: string) =>
  document.querySelector<T>(s)!;
const signed = new Intl.NumberFormat("en-US", {
  signDisplay: "exceptZero",
  maximumFractionDigits: 2,
});
const milliseconds = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 3,
});
export function formatRate(value: number) {
  if (value !== 0 && Math.abs(value) < 0.01)
    return (value > 0 ? "+" : "") + Number(value.toPrecision(2));
  return signed.format(value);
}

export function changeLabels(e: Entry) {
  if (e.velocity === null || e.delta === null || e.dtMs === null) return;
  return {
    delta: signed.format(e.delta),
    interval:
      "in " + (e.dtMs < 0.001 ? "<0.001" : milliseconds.format(e.dtMs)) + " ms",
    detail:
      e.data2 -
      e.delta +
      " → " +
      e.data2 +
      " · " +
      formatRate(e.velocity) +
      " CC/s",
  };
}

export function chartWindow(
  events: readonly Entry[],
  count: number,
  rate: boolean,
) {
  const visible = events.slice(-count);
  const bars = visible.map((e, i) => ({
    e,
    number: events.length - visible.length + i + 1,
    slot: count - visible.length + i,
    value: rate ? e.velocity! : e.data2,
  }));
  const top = rate
    ? Math.max(...bars.map((b) => Math.abs(b.value)), 0) || 1
    : 127;
  return { bars, top, bottom: rate ? -top : 0 };
}

export function chart(id: string, events: readonly Entry[]) {
  const tip = get("#tip");
  const box = get("#" + id + " .plot");
  const canvas = document.createElement("canvas");
  const notes = id === "notes",
    rate = id === "speed";
  const windowSize = document.createElement("select");
  windowSize.ariaLabel =
    (notes
      ? "Note velocity"
      : rate
        ? "Calculated pedal velocity"
        : "Sustain pedal position") + " observation count";
  for (const n of [50, 100, 250, 500])
    windowSize.add(new Option("Last " + n, String(n)));
  box.append(canvas, windowSize);
  const c = canvas.getContext("2d")!;
  let points: { x: number; number: number; e: Entry }[] = [];
  let hover: PointerEvent | undefined,
    index = 0,
    step = 0;
  function inspect() {
    if (!hover) return;
    const px = hover.offsetX;
    const near = points
      .filter((p) => Math.abs(p.x - px) <= Math.max(step / 2, 1))
      .sort((a, b) => Math.abs(a.x - px) - Math.abs(b.x - px));
    tip.hidden = !near.length;
    if (!near.length) return;
    const { e, number } = near[index % near.length];
    const change = rate ? changeLabels(e) : undefined;
    const detail = notes
      ? e.note + " (" + e.number + ") · Velocity " + e.data2
      : change
        ? "CC64 " + change.detail + "\n" + change.delta + " " + change.interval
        : "CC64 " + e.data2;
    tip.textContent =
      "#" +
      number +
      " · " +
      e.timeMs.toFixed(3) +
      " ms · Ch " +
      e.channel +
      "\n" +
      detail +
      (near.length > 1
        ? "\nClick to cycle " + near.length + " observations"
        : "");
    tip.style.left =
      Math.max(
        0,
        Math.min(innerWidth - tip.offsetWidth - 5, hover.clientX + 10),
      ) + "px";
    tip.style.top = Math.max(0, hover.clientY - tip.offsetHeight - 10) + "px";
  }
  canvas.onpointermove = (e) => {
    hover = e;
    index = 0;
    inspect();
  };
  canvas.onclick = (e) => {
    hover = e;
    index++;
    inspect();
  };
  canvas.onpointerleave = () => {
    hover = undefined;
    tip.hidden = true;
  };
  let pending = false;
  function schedule() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(draw);
  }
  windowSize.onchange = schedule;
  new ResizeObserver(schedule).observe(box);
  matchMedia("(prefers-color-scheme: dark)").addEventListener(
    "change",
    schedule,
  );
  window.addEventListener("resize", schedule);
  schedule();
  return schedule;

  function draw() {
    pending = false;
    const w = canvas.clientWidth,
      h = canvas.clientHeight,
      d = devicePixelRatio;
    if (
      canvas.width !== Math.round(w * d) ||
      canvas.height !== Math.round(h * d)
    ) {
      canvas.width = Math.round(w * d);
      canvas.height = Math.round(h * d);
    }
    c.setTransform(d, 0, 0, d, 0, 0);
    c.clearRect(0, 0, w, h);
    c.font = "11px system-ui";
    const css = getComputedStyle(box.parentElement!);
    const muted = css.getPropertyValue("--muted"),
      grid = css.getPropertyValue("--grid");
    const accent = getComputedStyle(
      box.parentElement!.querySelector(rate ? ".stats span" : "strong")!,
    ).color;
    const decrease = rate
      ? getComputedStyle(get("#speed .stats span:last-child")).color
      : accent;
    const count = Number(windowSize.value);
    const { bars, top, bottom } = chartWindow(events, count, rate);
    const ticks = rate ? [top, 0, -top] : [127, 96, 64, 32, 0];
    const format = (v: number) => String(+v.toPrecision(4));
    const left = Math.max(
      32,
      ...ticks.map((v) => c.measureText(format(v)).width + 10),
    );
    const width = w - left - 5,
      height = h - 40;
    const y = (v: number) => 9 + (height * (top - v)) / (top - bottom);
    function line(x: number, a: number, z: number, b: number, color: string) {
      c.strokeStyle = color;
      c.beginPath();
      c.moveTo(x, a);
      c.lineTo(z, b);
      c.stroke();
    }
    c.fillStyle = muted;
    c.textAlign = "right";
    for (const v of ticks) {
      c.fillText(format(v), left - 9, y(v) + 4);
      c.setLineDash(v === 0 ? [] : [3, 3]);
      line(left, y(v), left + width, y(v), rate && v === 0 ? muted : grid);
    }
    c.setLineDash([]);
    points = [];
    step = width / count;
    const baseline = y(0);
    for (const { e, number, slot, value } of bars) {
      const x = left + (slot + 0.5) * step;
      points.push({ x, number, e });
      c.fillStyle = value < 0 ? decrease : value === 0 ? muted : accent;
      // A tick centered on the baseline identifies an actual zero reading.
      if (value === 0)
        c.fillRect(x - step * 0.39, baseline - 1, step * 0.78, 2);
      else
        c.fillRect(x - step * 0.39, baseline, step * 0.78, y(value) - baseline);
    }
    if (points.length) {
      c.textAlign = "left";
      c.fillStyle = muted;
      c.fillText(
        "Events #" +
          points[0].number +
          (points.length > 1 ? "–" + events.length : ""),
        left,
        h - 4,
        Math.max(1, width - windowSize.offsetWidth - 8),
      );
    }
    if (!points.length) {
      c.textAlign = "center";
      c.fillStyle = muted;
      c.font = "13px system-ui";
      const message = notes
        ? "Waiting for notes"
        : rate
          ? "Waiting for two CC64 readings"
          : "Waiting for pedal data";
      const x = left + width / 2;
      const size = c.measureText(message).width + 18;
      c.fillStyle = css.backgroundColor;
      c.fillRect(x - size / 2, y(rate ? 0 : 64) - 11, size, 22);
      c.fillStyle = muted;
      c.fillText(message, x, y(rate ? 0 : 64) + 4);
    }
    inspect();
  }
}
