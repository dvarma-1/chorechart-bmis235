// Sends today's chore reminders as phone push notifications through ntfy.
// Run by the GitHub Actions workflow every morning.
//
//   node scripts/remind.mjs              send today's reminders
//   node scripts/remind.mjs 2026-12-13   send the reminders for that date
//   DRY_RUN=1 node scripts/remind.mjs    print them instead of sending
//   TEST_PERSON=Ava node scripts/remind.mjs   send a test notification to just Ava

import { readFile } from "node:fs/promises";
import { remindersFor, todayIn, topicFor, validate } from "../rotation.js";

const config = JSON.parse(await readFile(new URL("../chores.json", import.meta.url), "utf8"));

const problems = validate(config);
if (problems.length) {
  console.error("chores.json has problems:\n- " + problems.join("\n- "));
  process.exit(1);
}

const day = process.argv[2] || todayIn(config.timezone);
const dryRun = Boolean(process.env.DRY_RUN);
const siteUrl = process.env.SITE_URL || "";
const testPerson = (process.env.TEST_PERSON || "").trim();
let reminders;
if (testPerson) {
  const person = config.roommates.find((p) => p.toLowerCase() === testPerson.toLowerCase());
  if (!person) {
    console.error(`"${testPerson}" isn't one of the roommates: ${config.roommates.join(", ")}`);
    process.exit(1);
  }
  reminders = [{ person, title: "Test notification 🧹", message: "This is a test from the chore chart. If you can see this, your chore reminders are working!" }];
} else {
  reminders = remindersFor(config, day);
}

console.log(`${day}: ${reminders.length} reminder(s)${dryRun ? " (dry run, nothing sent)" : ""}`);

let failed = 0;
for (const r of reminders) {
  const url = `${config.ntfyServer.replace(/\/$/, "")}/${topicFor(config, r.person)}`;
  console.log(`\n→ ${r.person} (${url})\n  ${r.title}\n  ${r.message.replace(/\n/g, "\n  ")}`);
  if (dryRun) continue;

  const headers = { Title: r.title, Tags: "broom" };
  if (siteUrl) headers.Click = siteUrl;
  const res = await fetch(url, { method: "POST", body: r.message, headers });
  if (!res.ok) {
    failed++;
    console.error(`  failed: HTTP ${res.status} ${await res.text()}`);
  }
}

if (failed) process.exit(1);
