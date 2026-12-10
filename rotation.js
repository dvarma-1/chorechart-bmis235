// Shared chore-rotation logic, used by the web page (index.html) and by the
// reminder script (scripts/remind.mjs), so both always agree on who has what.

const DAY_MS = 24 * 60 * 60 * 1000;

export const FREQUENCY_LABELS = {
  daily: "Every day",
  every2days: "Every 2 days",
  weekly: "Once a week",
};

// Today's date as "YYYY-MM-DD" in the apartment's time zone.
export function todayIn(timezone, now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

function toUtcMidnight(dayString) {
  const [y, m, d] = dayString.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

export function addDays(dayString, n) {
  return new Date(toUtcMidnight(dayString) + n * DAY_MS).toISOString().slice(0, 10);
}

export function daysSinceStart(config, dayString) {
  return Math.round((toUtcMidnight(dayString) - toUtcMidnight(config.rotationStart)) / DAY_MS);
}

export function weekNumber(config, dayString) {
  return Math.floor(daysSinceStart(config, dayString) / 7);
}

// First day (Sunday) of the rotation week that contains dayString.
export function weekStart(config, dayString) {
  return addDays(config.rotationStart, weekNumber(config, dayString) * 7);
}

export function isSunday(dayString) {
  return new Date(toUtcMidnight(dayString)).getUTCDay() === 0;
}

function mod(a, n) {
  return ((a % n) + n) % n;
}

// Who does each chore in the week containing dayString.
// Every chore takes one "slot" per person it needs ("people", default 1), and
// slots are handed out to the roommates in order. Each week everyone moves on
// one slot, so over a full cycle each roommate does every chore.
// A chore with "sameAs" goes to whoever has that other chore.
export function assignments(config, dayString) {
  const week = weekNumber(config, dayString);
  const people = config.roommates;
  let slot = 0;
  const result = config.chores.map((chore) => {
    if (chore.sameAs) return { ...chore, people: [] };
    const count = chore.people || 1;
    const assigned = [];
    for (let k = 0; k < count; k++) assigned.push(people[mod(slot++ + week, people.length)]);
    return { ...chore, people: assigned };
  });
  for (const chore of result) {
    if (chore.sameAs) chore.people = result.find((c) => c.name === chore.sameAs).people;
  }
  return result;
}

// Is this chore due on dayString?
export function isDueOn(config, chore, dayString) {
  const days = daysSinceStart(config, dayString);
  if (chore.frequency === "daily") return true;
  if (chore.frequency === "every2days") return mod(days, 2) === 0;
  if (chore.frequency === "weekly") return mod(days, 7) === 0;
  throw new Error(`Unknown frequency "${chore.frequency}" for "${chore.name}"`);
}

export function topicFor(config, person) {
  const slug = person.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `${config.ntfyTopicPrefix}-${slug}`;
}

// The reminder each roommate should get on dayString (null = nothing to send).
export function remindersFor(config, dayString) {
  const week = assignments(config, dayString);
  const sunday = isSunday(dayString);
  return config.roommates
    .map((person) => {
      const mine = week.filter((c) => c.people.includes(person));
      const lines = [];
      const due = mine.filter((c) => c.frequency !== "weekly" && isDueOn(config, c, dayString));
      if (sunday && mine.length) {
        lines.push("Your chores this week:");
        for (const c of mine) {
          const partners = c.people.filter((p) => p !== person);
          const withText = partners.length ? `, with ${partners.join(" & ")}` : "";
          lines.push(`• ${c.name} (${FREQUENCY_LABELS[c.frequency].toLowerCase()}${withText})`);
        }
        if (due.length) lines.push("", `Due today: ${due.map((c) => c.name).join(", ")}`);
        return { person, title: "New week of chores", message: lines.join("\n") };
      }
      if (!due.length) return null;
      for (const c of due) lines.push(`• ${c.name}`);
      return { person, title: "Chores due today", message: lines.join("\n") };
    })
    .filter(Boolean);
}

export function validate(config) {
  const problems = [];
  if (!Array.isArray(config.roommates) || config.roommates.length === 0) problems.push("Add at least one roommate.");
  if (!Array.isArray(config.chores) || config.chores.length === 0) problems.push("Add at least one chore.");
  const names = (config.chores || []).map((c) => c.name);
  for (const c of config.chores || []) {
    if (c.sameAs && !names.includes(c.sameAs)) problems.push(`"${c.name}" says sameAs "${c.sameAs}", but there is no chore with that name.`);
    if (c.people && !(Number.isInteger(c.people) && c.people >= 1 && c.people <= (config.roommates || []).length)) problems.push(`"${c.name}" needs between 1 and ${(config.roommates || []).length} people.`);
    if (!FREQUENCY_LABELS[c.frequency]) problems.push(`"${c.name}" has frequency "${c.frequency}"; use daily, every2days or weekly.`);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(config.rotationStart || "") || !isSunday(config.rotationStart)) {
    problems.push("rotationStart must be a Sunday written as YYYY-MM-DD.");
  }
  return problems;
}
