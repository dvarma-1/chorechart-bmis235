# Chore Chart

A shared chore chart for the apartment. The home page (`index.html`) explains the project. The chart is split into `this-week.html`, `next-week.html`, `rotation.html` and `reminders.html`, which share `style.css` and `pages.js`. Chores rotate to the next roommate every
Sunday, and everyone gets reminders on their phone through the free
[ntfy](https://ntfy.sh) app:

- **Sunday morning:** your chores for the week.
- **Other days:** a reminder on each day one of your daily or every-2-days chores is due.

## Changing roommates or chores

Edit `chores.json`:

| Setting | What it does |
| --- | --- |
| `roommates` | Names, in rotation order. |
| `jobs` | One set of chores per roommate. Each Sunday everyone moves on to the next job in the list (and from the last job back to the first). Two jobs next to each other can't share a chore, or someone would do it two weeks in a row; the tests catch this. |
| chore `frequency` | `daily`, `every2days` or `weekly`. |
| chore in two jobs | A chore with the same name in two jobs (like a bathroom) is shared by the two people who have those jobs. |
| chore `alternates` | Use instead of `name` for a chore that switches every week, e.g. air fryer one week, towels and bath mats the next. After each full rotation it skips one switch, so everyone takes turns on both. |
| `rotationStart` | A Sunday (YYYY-MM-DD). In that week the first job goes to the first roommate, the second job to the second roommate, and so on. |
| `timezone` | The apartment's time zone, so "today" is the right day. |
| `ntfyTopicPrefix` | The start of everyone's ntfy topic. Anyone who knows a topic name can read its reminders, so keep it hard to guess. |

## How the reminders are sent

`.github/workflows/reminders.yml` runs `scripts/remind.mjs` every morning at
17:07 UTC (about 9 am Pacific). To test it, open the **Actions** tab, choose **Chore reminders**,
click **Run workflow** and tick **dry run**.

GitHub pauses scheduled workflows in a repository that has had no commits for 60
days. If that happens, the Actions tab shows a button to turn it back on.

## Running the tests

```bash
npm test
```
