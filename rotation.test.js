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
  timezone: "America/New_York",
  ntfyServer: "https://ntfy.sh",
  ntfyTopicPrefix: "t",
};

const who = (day) => assignments(config, day).map((c) => c.person).join("");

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

test("the real chores.json is valid", () => {
  const real = JSON.parse(readFileSync(new URL("./chores.json", import.meta.url)));
  assert.deepEqual(validate(real), []);
});
