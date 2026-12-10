// Shared chore-rotation logic, used by the web page (the chart pages, via pages.js) and by the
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

// The name a chore has in a given week. A chore with "alternates" switches
// between those names every week (e.g. air fryer one week, towels the next).
// After each full rotation the pattern skips one step, so the next time a
// roommate gets this job they do the other chore and everyone takes turns on both.
export function choreName(config, chore, dayString) {
  if (!chore.alternates) return chore.name;
  const week = weekNumber(config, dayString);
  const cycle = Math.floor(week / config.jobs.length);
  return chore.alternates[mod(week + cycle, chore.alternates.length)];
}

// Who has each job in the week containing dayString.
// A "job" is a set of chores one person does together for the week. Each
// Sunday everyone moves on to the next job, so over a full cycle each roommate
// does every job once.
export function jobAssignments(config, dayString) {
  const week = weekNumber(config, dayString);
  const people = config.roommates;
  return config.jobs.map((job, j) => ({ ...job, person: people[mod(j - week, people.length)] }));
}

// Every chore for the week, with everyone doing it. A chore that appears in
// two jobs (like a bathroom) is shared by the two people who have those jobs.
export function assignments(config, dayString) {
  const byName = new Map();
  for (const job of jobAssignments(config, dayString)) {
    for (const chore of job.chores) {
      const name = choreName(config, chore, dayString);
      if (!byName.has(name)) byName.set(name, { ...chore, name, people: [] });
      byName.get(name).people.push(job.person);
    }
  }
  return [...byName.values()];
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
  const people = config.roommates || [];
  const jobs = config.jobs || [];
  if (!Array.isArray(config.roommates) || people.length === 0) problems.push("Add at least one roommate.");
  if (!Array.isArray(config.jobs) || jobs.length === 0) problems.push("Add at least one job.");
  if (jobs.length && people.length && jobs.length !== people.length) {
    problems.push(`There are ${people.length} roommates but ${jobs.length} jobs; there should be one job per roommate.`);
  }
  for (const [j, job] of jobs.entries()) {
    if (!Array.isArray(job.chores) || job.chores.length === 0) problems.push(`Job ${j + 1} has no chores.`);
    for (const c of job.chores || []) {
      const label = c.name || (c.alternates || []).join(" / ");
      if (!c.name && !(Array.isArray(c.alternates) && c.alternates.length)) problems.push(`A chore in job ${j + 1} needs a name.`);
      if (!FREQUENCY_LABELS[c.frequency]) problems.push(`"${label}" has frequency "${c.frequency}"; use daily, every2days or weekly.`);
    }
  }
  // Each Sunday everyone moves from one job to the next one in the list (and
  // from the last job back to the first), so two jobs next to each other must
  // not share a chore, or someone would do that chore two weeks in a row.
  const namesOf = (job) => new Set((job.chores || []).flatMap((c) => (c.name ? [c.name] : c.alternates || [])));
  if (jobs.length > 1) {
    for (const [j, job] of jobs.entries()) {
      const k = (j + 1) % jobs.length;
      const next = namesOf(jobs[k]);
      for (const name of namesOf(job)) {
        if (next.has(name)) problems.push(`Jobs ${j + 1} and ${k + 1} both have "${name}", so someone would do it two weeks in a row. Move one of them so they aren't next to each other.`);
      }
    }
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(config.rotationStart || "") || !isSunday(config.rotationStart)) {
    problems.push("rotationStart must be a Sunday written as YYYY-MM-DD.");
  }
  return problems;
}
