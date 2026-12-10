import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { assignments, isDueOn, remindersFor, validate, weekStart } from "./rotation.js";

const config = {
  roommates: ["A", "B", "C"],
  chores: [
    { name: "Dishes", frequency: "daily" },
    { name: "Trash", frequency: "every2days" },
    { name: "Bathroom", frequency: "weekly" },
  ],
  rotationStart: "2026-12-06",
  timezone: "America/Los_Angeles",
  ntfyServer: "https://ntfy.sh",
  ntfyTopicPrefix: "t",
};

const who = (day) => assignments(config, day).map((c) => c.people.join("")).join("");

test("chores move to the next roommate each Sunday", () => {
  assert.equal(who("2026-12-06"), "ABC");
  assert.equal(who("2026-12-12"), "ABC"); // Saturday, same week
  assert.equal(who("2026-12-13"), "BCA");
  assert.equal(who("2026-12-20"), "CAB");
  assert.equal(who("2026-12-27"), "ABC");
  assert.equal(weekStart(config, "2026-12-16"), "2026-12-13");
});

test("trash is due every other day, across week boundaries", () => {
  const trash = config.chores[1];
  const due = ["06", "07", "08", "09", "10", "11", "12", "13", "14"].map((d) => isDueOn(config, trash, `2026-12-${d}`));
  assert.deepEqual(due, [true, false, true, false, true, false, true, false, true]);
});

test("Sunday sends everyone their week; weekdays only what's due", () => {
  const sunday = remindersFor(config, "2026-12-06");
  assert.equal(sunday.length, 3);
  assert.match(sunday.find((r) => r.person === "B").message, /Trash/);

  const monday = remindersFor(config, "2026-12-07");
  assert.deepEqual(monday.map((r) => r.person), ["A"]); // dishes only; trash not due
  const tuesday = remindersFor(config, "2026-12-08");
  assert.deepEqual(tuesday.map((r) => r.person), ["A", "B"]);
});

const real = JSON.parse(readFileSync(new URL("./chores.json", import.meta.url)));

test("the real chores.json is valid", () => {
  assert.deepEqual(validate(real), []);
});

test("shared chores get two different people; the dishmat follows the dish rack", () => {
  for (let w = 0; w < 12; w++) {
    const day = `2026-12-${String(13 + (w % 3) * 7).padStart(2, "0")}`;
    const week = assignments(real, day);
    const get = (name) => week.find((c) => c.name === name).people;
    const big = get("Clean the big bathroom"), small = get("Clean the small bathroom");
    assert.equal(big.length, 2);
    assert.notEqual(big[0], big[1]);
    assert.equal(new Set([...big, ...small]).size, 4); // nobody does both bathrooms
    assert.deepEqual(get("Wash the dishmat"), get("Empty the dish rack"));
  }
});

test("over six weeks everyone takes each chore slot exactly once", () => {
  const counts = {};
  for (let w = 0; w < 6; w++) {
    const day = new Date(Date.UTC(2026, 11, 13 + w * 7)).toISOString().slice(0, 10);
    for (const c of assignments(real, day)) {
      if (c.sameAs) continue;
      for (const p of new Set(c.people)) counts[`${p}|${c.name}`] = (counts[`${p}|${c.name}`] || 0) + 1;
    }
  }
  for (const p of real.roommates) {
    assert.equal(counts[`${p}|Empty the dish rack`], 1);
    assert.equal(counts[`${p}|Take out the trash`], 1);
    assert.equal(counts[`${p}|Clean the big bathroom`], 2);
  }
});

test("a sameAs pointing at a missing chore is reported", () => {
  const bad = { ...config, chores: [...config.chores, { name: "X", frequency: "weekly", sameAs: "Nope" }] };
  assert.equal(validate(bad).length, 1);
});
