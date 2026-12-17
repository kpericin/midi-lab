import test from "node:test";
import assert from "node:assert/strict";
import { parse, Meter, csv, json } from "./dist/midi.js";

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
