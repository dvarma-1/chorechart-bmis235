import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { assignments, isDueOn, jobAssignments, remindersFor, validate, weekStart } from "./rotation.js";

const real = JSON.parse(readFileSync(new URL("./chores.json", import.meta.url)));
const sunday = (w) => new Date(Date.UTC(2026, 11, 13 + w * 7)).toISOString().slice(0, 10);
const altJob = (day) => jobAssignments(real, day).find((j) => j.chores.some((c) => c.alternates));
const choresOf = (person, day) =>
  assignments(real, day).filter((c) => c.people.includes(person)).map((c) => c.name).sort();

test("the real chores.json is valid", () => {
  assert.deepEqual(validate(real), []);
});

test("everyone moves on to the next set of chores each Sunday", () => {
  const who = (day) => jobAssignments(real, day).map((j) => j.person).join(",");
  assert.equal(who("2026-12-13"), "Molly,Ava,Olivia,Hayley,Diya,Nora");
  assert.equal(who("2026-12-19"), "Molly,Ava,Olivia,Hayley,Diya,Nora"); // Saturday, same week
  assert.equal(who("2026-12-20"), "Nora,Molly,Ava,Olivia,Hayley,Diya");
  assert.equal(who(sunday(6)), who(sunday(0))); // full cycle after 6 weeks
  assert.equal(weekStart(real, "2026-12-16"), "2026-12-13");
});

test("each set of chores matches the apartment's rules", () => {
  const day = "2026-12-13";
  assert.deepEqual(choresOf("Diya", day), ["Take out the trash"]);
  assert.deepEqual(choresOf("Nora", day), ["Empty the dish rack", "Wash the dishmat"]);
  assert.deepEqual(choresOf("Molly", day), ["Clean the big bathroom", "Wipe the counter and dining table"]);
  assert.deepEqual(choresOf("Ava", day), ["Clean the small bathroom", "Vacuum and Swiffer"]);
  assert.deepEqual(choresOf("Olivia", day), ["Clean out the sink", "Clean the big bathroom"]);
  assert.deepEqual(choresOf("Hayley", day), ["Clean the air fryer", "Clean the small bathroom"]);
});

test("bathrooms are shared by the two people with those jobs", () => {
  const week = assignments(real, "2026-12-13");
  assert.deepEqual(week.find((c) => c.name === "Clean the big bathroom").people, ["Molly", "Olivia"]);
  assert.deepEqual(week.find((c) => c.name === "Clean the small bathroom").people, ["Ava", "Hayley"]);
});

test("air fryer and towels/bath mats switch every other week", () => {
  const extra = (w) => choresOf(altJob(sunday(w)).person, sunday(w)).filter((n) => !n.includes("bathroom"))[0];
  assert.equal(extra(0), "Clean the air fryer");
  assert.equal(extra(1), "Wash the communal towels and bath mats");
  assert.equal(extra(2), "Clean the air fryer");
  assert.equal(extra(3), "Wash the communal towels and bath mats");
});

test("everyone takes turns on both the air fryer and the towels", () => {
  const got = {};
  for (let w = 0; w < 12; w++) {
    const job = altJob(sunday(w));
    const name = choresOf(job.person, sunday(w)).find((n) => !n.includes("bathroom"));
    (got[job.person] ||= []).push(name);
  }
  for (const person of real.roommates) {
    assert.equal(got[person].length, 2);
    assert.notEqual(got[person][0], got[person][1], `${person} got ${got[person]}`);
  }
});

test("trash is due every other day, across week boundaries", () => {
  const trash = { frequency: "every2days" };
  const due = [13, 14, 15, 16, 17, 18, 19, 20, 21].map((d) => isDueOn(real, trash, `2026-12-${d}`));
  assert.deepEqual(due, [true, false, true, false, true, false, true, false, true]);
});

test("Sunday sends everyone their week; weekdays only what's due", () => {
  assert.equal(remindersFor(real, "2026-12-13").length, 6);
  assert.match(remindersFor(real, "2026-12-13").find((r) => r.person === "Molly").message, /with Olivia/);
  // Monday: dish rack, counter, sink (trash not due)
  assert.deepEqual(remindersFor(real, "2026-12-14").map((r) => r.person), ["Molly", "Olivia", "Nora"]);
  // Tuesday: trash is due too
  assert.deepEqual(remindersFor(real, "2026-12-15").map((r) => r.person), ["Molly", "Olivia", "Diya", "Nora"]);
});

test("a mismatch between roommates and jobs is reported", () => {
  assert.equal(validate({ ...real, roommates: real.roommates.slice(0, 5) }).length, 1);
});

test("this week (Dec 6-12) stays the same as before the reorder", () => {
  const day = "2026-12-08";
  assert.deepEqual(choresOf("Nora", day), ["Take out the trash"]);
  assert.deepEqual(choresOf("Molly", day), ["Empty the dish rack", "Wash the dishmat"]);
  assert.deepEqual(choresOf("Ava", day), ["Clean the big bathroom", "Wipe the counter and dining table"]);
  assert.deepEqual(choresOf("Hayley", day), ["Clean out the sink", "Clean the big bathroom"]);
  assert.deepEqual(choresOf("Olivia", day), ["Clean the small bathroom", "Vacuum and Swiffer"]);
  assert.deepEqual(choresOf("Diya", day), ["Clean the air fryer", "Clean the small bathroom"]);
});

test("nobody has the same chore two weeks in a row", () => {
  for (let w = -1; w < 24; w++) {
    for (const person of real.roommates) {
      const now = choresOf(person, sunday(w));
      const next = new Set(choresOf(person, sunday(w + 1)));
      for (const name of now) assert.ok(!next.has(name), `${person} has "${name}" in the weeks of ${sunday(w)} and ${sunday(w + 1)}`);
    }
  }
});

test("jobs next to each other that share a chore are reported", () => {
  const [a, b, c, ...rest] = real.jobs;
  const problems = validate({ ...real, jobs: [a, c, b, ...rest] }); // both bathrooms' jobs side by side
  assert.equal(problems.length, 2);
  assert.match(problems[0], /Jobs 1 and 2 both have "Clean the big bathroom"/);
});
