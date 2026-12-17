import type { Entry } from "./midi.js";

export const get = <T extends HTMLElement = HTMLElement>(s: string) =>
  document.querySelector<T>(s)!;
const tip = get("#tip");
export function chart(id: string) {
  const box = get("#" + id + " .plot");
  const canvas = document.createElement("canvas");
  const notes = id === "notes",
    rate = id === "speed";
  const windowSize = document.createElement("select");
  windowSize.ariaLabel = id + " chart window";
  for (const s of [5, 10, 30]) windowSize.add(new Option(s + " s", String(s)));
  windowSize.value = "10";
  box.append(canvas);
  if (!notes) box.append(windowSize);
  const c = canvas.getContext("2d")!;
  let points: { x: number; y: number; e: Entry }[] = [];
  let hover: PointerEvent | undefined,
    index = 0;
  let lastWindow = "";
  let firstEvent: Entry | undefined,
    inspecting = false;
  function inspect() {
    if (!hover) return;
    const px = hover.offsetX,
      py = hover.offsetY;
    const near = points.filter(
      (p) => Math.abs(p.x - px) < (notes ? canvas.clientWidth / 96 : 6),
    );
    near.sort((a, b) => Math.abs(a.y - py) - Math.abs(b.y - py));
    inspecting = !!near.length;
    tip.hidden = !near.length;
    if (!near.length) return;
    const e = near[index % near.length].e;
    const detail = notes
      ? e.note + " (" + e.number + ") · Velocity " + e.data2
      : "CC64 " +
        e.data2 +
        (rate
          ? " · " + e.velocity + " CC/s\nΔ " + e.delta + " in " + e.dtMs + " ms"
          : "");
    tip.textContent =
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
  return (events: Entry[], now: number) => {
    const w = canvas.clientWidth,
      h = canvas.clientHeight,
      d = devicePixelRatio;
    if (
      !notes &&
      hover &&
      inspecting &&
      points.length &&
      firstEvent === events[0] &&
      lastWindow === windowSize.value &&
      canvas.width === Math.round(w * d)
    )
      return;
    lastWindow = windowSize.value;
    firstEvent = events[0];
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
      box.parentElement!.querySelector("strong")!,
    ).color;
    const duration = +windowSize.value * 1000;
    const end = now;
    const start = end - duration;
    let i = events.length;
    if (notes) i = Math.max(0, i - 48);
    else while (i && events[i - 1].timeMs >= start) i--;
    let limit = 0;
    if (rate)
      for (let j = i; j < events.length; j++)
        limit = Math.max(limit, Math.abs(events[j].velocity!));
    const top = rate ? limit || 1 : 127;
    const ticks = rate ? [top, 0, -top] : [127, 96, 64, 32, 0];
    const format = (v: number) => String(+v.toPrecision(4));
    const left = Math.max(
      32,
      ...ticks.map((v) => c.measureText(format(v)).width + 10),
    );
    const width = w - left - 5,
      height = h - (notes ? 18 : 40);
    const y = (v: number) => 9 + (height * (top - v)) / (rate ? top * 2 : 127);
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
    if (!notes) {
      c.textAlign = "left";
      for (let j = 0; j < 4; j++)
        c.fillText(
          "−" + ((duration / 1000) * (4 - j)) / 4 + "s",
          left + (j * width) / 4,
          h - 4,
        );
    }
    points = [];
    c.fillStyle = accent;
    const channels = new Map<number, (typeof points)[number]>();
    const step = width / 48;
    for (; i < events.length; i++) {
      const e = events[i];
      const x =
        left +
        (notes
          ? (48 - events.length + i + 0.5) * step
          : (width * (e.timeMs - start)) / duration);
      const a = y(rate ? e.velocity! : e.data2);
      const point = { x, y: a, e };
      points.push(point);
      if (notes) c.fillRect(x - step * 0.39, a, step * 0.78, y(0) - a);
      else {
        if (rate) line(x, y(0), x, a, accent);
        else {
          const previous = channels.get(e.channel!);
          channels.set(e.channel!, point);
          if (
            previous &&
            previous.e.deviceId === e.deviceId &&
            e.dtMs !== null
          ) {
            line(previous.x, previous.y, x, previous.y, accent);
            line(x, previous.y, x, a, accent);
          }
        }
        c.beginPath();
        c.arc(x, a, 2.6, 0, Math.PI * 2);
        c.fill();
      }
    }
    if (!points.length) {
      c.textAlign = "center";
      c.fillStyle = muted;
      c.font = "13px system-ui";
      const message = notes
        ? "Waiting for notes"
        : events.length
          ? "No recent data"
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
  };
}
