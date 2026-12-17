import test from "node:test";
import assert from "node:assert/strict";
import { parse, Meter, csv, json } from "./dist/midi.js";
import { chartWindow, changeLabels } from "./dist/chart.js";

test("note messages retain release velocity and original bytes", () => {
  const on = parse([0x92, 60, 95]);
  assert.deepEqual(
    [on.type, on.channel, on.note, on.data2],
    ["Note on", 3, "C4", 95],
  );
  const off = parse([0x82, 61, 23]);
  assert.deepEqual([off.type, off.note, off.data2], ["Note off", "C♯4", 23]);
  const zero = parse([0x9f, 69, 0]);
  assert.deepEqual(
    [zero.type, zero.channel, zero.bytes],
    ["Note off", 16, [159, 69, 0]],
  );
  assert.equal(parse([248]).channel, null);
});
function setup() {
  const meter = new Meter();
  const cc = (time, pos, ch = 1, id = "a") =>
    meter.receive(id, 'Keys, "A"', time, [175 + ch, 64, pos]);
  return { meter, cc };
}
test("binary pedal, fractional milliseconds and signed rates", () => {
  const { cc } = setup();
  assert.equal(cc(0, 0).velocity, null);
  const up = cc(12.5, 127);
  assert.deepEqual([up.delta, up.dtMs, up.velocity], [127, 12.5, 10160]);
  assert.equal(cc(112.5, 0).velocity, -1270);
});
test("continuous values, repeats and identical timestamps", () => {
  const { cc } = setup();
  cc(1, 30);
  assert.equal(cc(11, 33).velocity, 300);
  assert.equal(cc(21, 33).velocity, 0);
  const same = cc(21, 42);
  assert.deepEqual([same.delta, same.dtMs, same.velocity], [9, 0, null]);
  assert.equal(cc(41, 40).velocity, -100);
});
test("device and channel histories are independent, including reconnect", () => {
  const { meter, cc } = setup();
  cc(0, 1);
  assert.equal(cc(1, 10, 2).velocity, null);
  assert.equal(cc(2, 20, 1, "b").velocity, null);
  meter.receive("a", "Keys", 3, [176, 65, 127]);
  assert.equal(cc(10, 2).velocity, 100);
  assert.equal(cc(11, 12, 2).velocity, 200);
  meter.disconnect("a");
  assert.equal(cc(12, 21, 1, "b").velocity, 100);
  assert.equal(cc(12, 55).velocity, null);
  assert.equal(cc(12, 55, 2).velocity, null);
  meter.reset();
  assert.equal(cc(14, 32, 1, "b").velocity, null);
});
test("CSV escapes device names and preserves bytes, zeroes and missing values", () => {
  const { cc } = setup();
  const rows = [cc(0, 0), cc(10, 12)];
  assert.deepEqual(csv(rows).split("\r\n").slice(1), [
    '0,"a","Keys, ""A""",1,"Control change",,64,64,0,"B0 40 00",,,',
    '10,"a","Keys, ""A""",1,"Control change",,64,64,12,"B0 40 0C",12,10,1200',
  ]);
});
test("JSON preserves channel, order, bytes and nulls", () => {
  const { cc } = setup();
  const rows = [cc(1, 55), cc(1, 66), cc(2, 65)];
  assert.deepEqual(JSON.parse(json(rows)), rows);
});

test("simultaneous notes and long gaps occupy equal consecutive slots", () => {
  const meter = new Meter();
  const notes = [0, 0, 123456.75].map((time, i) =>
    meter.receive("a", "Keys", time, [144, 60 + i, 90 + i]),
  );
  const { bars, top, bottom } = chartWindow(notes, 50, false);
  assert.deepEqual([bottom, top], [0, 127]);
  assert.deepEqual(
    bars.map((b) => [b.number, b.slot, b.value, b.e.timeMs]),
    [
      [1, 47, 90, 0],
      [2, 48, 91, 0],
      [3, 49, 92, 123456.75],
    ],
  );
});

test("observation counts change only the visible slice, preserving raw CC64 zeros and indices", () => {
  const { cc } = setup();
  const events = Array.from({ length: 501 }, (_, i) =>
    cc(i * 3.125, i % 2 ? 127 : 0),
  );
  const before = json(events);
  for (const count of [50, 100, 250, 500]) {
    const { bars, top, bottom } = chartWindow(events, count, false);
    assert.deepEqual([bottom, top], [0, 127]);
    assert.equal(bars.length, count);
    assert.equal(bars[0].number, 502 - count);
    assert.equal(bars.at(-1).value, 0);
    assert.equal(bars.at(-1).number, 501);
  }
  assert.equal(json(events), before);
});

test("rate bars use only valid calculations and scale symmetrically to visible values", () => {
  const { cc } = setup();
  const events = [
    cc(0, 0),
    cc(1, 127),
    cc(1, 100),
    cc(11, 95),
    cc(21, 95),
    cc(41, 97),
  ];
  const rates = events.filter((e) => e.velocity !== null);
  const full = chartWindow(rates, 50, true);
  assert.deepEqual(
    full.bars.map((b) => b.value),
    [127000, -500, 0, 100],
  );
  assert.deepEqual([full.bottom, full.top], [-127000, 127000]);
  const recent = chartWindow(rates, 3, true);
  assert.deepEqual([recent.bottom, recent.top], [-500, 500]);
  assert.deepEqual(chartWindow([], 50, true).bars, []);
});

test("pedal labels describe consecutive reports without changing the measurement", () => {
  const { cc } = setup();
  assert.equal(changeLabels(cc(0, 100)), undefined);
  const event = cc(20, 68);
  assert.deepEqual(changeLabels(event), {
    delta: "-32",
    interval: "in 20 ms",
    detail: "100 → 68 · -1,600 CC/s",
  });
  assert.equal(changeLabels(cc(20, 70)), undefined);
  const increase = cc(23, 75);
  assert.equal(changeLabels(increase).detail, "70 → 75 · +1,666.67 CC/s");
  assert.equal(increase.velocity, 5000 / 3);
  assert.equal(changeLabels(cc(23.125, 75)).interval, "in 0.125 ms");
});
