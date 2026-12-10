// Fills in the chore pages (this week, next week, upcoming rotation, reminders).
// Each page says which one it is with <main data-page="...">.

import {
  FREQUENCY_LABELS, addDays, assignments, isDueOn, jobAssignments, todayIn, topicFor, validate, weekStart,
} from "./rotation.js";

const app = document.querySelector("main");
const subtitle = document.getElementById("subtitle");

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  for (const c of children) node.append(c);
  return node;
}

function prettyDate(day, opts = { weekday: "short", month: "short", day: "numeric" }) {
  return new Date(day + "T12:00:00Z").toLocaleDateString("en-US", { ...opts, timeZone: "UTC" });
}

function weekRange(start) {
  return `${prettyDate(start)} – ${prettyDate(addDays(start, 6))}`;
}

function personCards(config, day, markToday) {
  const week = assignments(config, day);
  const cards = el("div", { class: "cards" });
  for (const person of config.roommates) {
    const mine = week.filter((c) => c.people.includes(person));
    const list = el("ul");
    for (const c of mine) {
      const partners = c.people.filter((p) => p !== person);
      const withText = partners.length ? ` · with ${partners.join(" & ")}` : "";
      const item = el("li", {}, c.name, " ", el("span", { class: "freq" }, `· ${FREQUENCY_LABELS[c.frequency].toLowerCase()}${withText}`));
      if (markToday && isDueOn(config, c, day) && c.frequency !== "weekly") item.append(el("span", { class: "today" }, "today"));
      list.append(item);
    }
    cards.append(el("div", { class: "card" }, el("h3", {}, person), mine.length ? list : el("p", { class: "none" }, "Nothing this week")));
  }
  return cards;
}

function rotationTable(config, day, pastWeeks, futureWeeks) {
  const current = weekStart(config, day);
  const starts = [];
  for (let i = -pastWeeks; i < futureWeeks; i++) {
    const s = addDays(current, i * 7);
    if (i < 0 && s < config.rotationStart) continue; // no history before the rotation began
    starts.push(s);
  }

  const head = el("tr", {}, el("th", {}, "Chores"));
  for (const s of starts) {
    const label = s === current ? "This week" : `Week of ${prettyDate(s, { month: "short", day: "numeric" })}`;
    head.append(el("th", s === current ? { class: "current" } : {}, label));
  }
  const body = el("tbody");
  config.jobs.forEach((job, j) => {
    const label = el("td", { class: "chores" });
    job.chores.forEach((chore, k) => {
      if (k) label.append(el("br"));
      const name = chore.alternates ? chore.alternates.join(" / ") : chore.name;
      const freq = chore.alternates ? "alternates weekly" : FREQUENCY_LABELS[chore.frequency].toLowerCase();
      label.append(name, " ", el("span", { class: "freq" }, `· ${freq}`));
    });
    const row = el("tr", {}, label);
    for (const s of starts) {
      row.append(el("td", { class: s === current ? "person current" : "person" }, jobAssignments(config, s)[j].person));
    }
    body.append(row);
  });
  return el("div", { class: "table-scroll" }, el("table", {}, el("thead", {}, head), body));
}

function topicList(config) {
  const list = el("ul", { class: "topics" });
  for (const person of config.roommates) {
    list.append(el("li", {}, el("strong", {}, person), ": ", el("code", {}, topicFor(config, person))));
  }
  return list;
}

const pages = {
  "this-week"(config, today) {
    const start = weekStart(config, today);
    subtitle.textContent = weekRange(start);
    app.append(
      el("h2", {}, `Today is ${prettyDate(today, { weekday: "long", month: "long", day: "numeric" })}`),
      personCards(config, today, true),
    );
  },
  "next-week"(config, today) {
    const start = addDays(weekStart(config, today), 7);
    subtitle.textContent = `${weekRange(start)} · everyone moves on to their next set of chores on Sunday`;
    app.append(personCards(config, start, false));
  },
  rotation(config, today) {
    subtitle.textContent = "Each Sunday, everyone moves on to the next set of chores. Scroll sideways to see more weeks.";
    const hasPast = addDays(weekStart(config, today), -7) >= config.rotationStart;
    app.append(
      rotationTable(config, today, 2, config.jobs.length),
      hasPast ? el("p", { class: "freq" }, "The two weeks before this one are shown so everyone can see who had which chore.") : "",
    );
  },
  reminders(config) {
    document.getElementById("topics").append(topicList(config));
  },
};

try {
  const config = await (await fetch("./chores.json", { cache: "no-store" })).json();
  const problems = validate(config);
  if (problems.length) throw new Error(problems.join(" "));
  pages[app.dataset.page](config, todayIn(config.timezone));
} catch (err) {
  app.append(el("div", { class: "error" }, "Couldn't load the chore chart: " + err.message));
}
