# CLAUDE.md

## What this project is

**Grove** is a personal, forest-themed progress tracker that runs locally on my laptop. I use it to
enter **projects** (long-running goals like a thesis) and **daily routines** (checklists like
"Get out of bed" or "Bedtime"), then track my progress on them through the day. Each tracker is
shown as a potion flask that fills from 0 to 100%, with a pixel-art hero walking along the top
and a log of my progress (the Trail log) below.

It is a single-user app. It has no accounts, no cloud and no build step.

**It runs on my Mac and is used in a desktop browser on that Mac, not on a phone.** Design and
test for a laptop screen with a mouse/trackpad and keyboard. Mobile layouts and touch support are
not a priority, so don't spend effort on them unless I ask.

## Running it

```bash
npm start            # = node server.js → http://localhost:4321
PORT=5000 npm start  # different port
GROVE_DATA_DIR=/some/dir npm start  # keep the data files somewhere else
```

- Needs Node 18+. **There are no dependencies.** Keep it that way: use only Node built-ins on the
  server and vanilla JS (ES modules) in the browser, with no bundler or framework.
- The server binds to `127.0.0.1` only.
- No test suite or linter exists. To check a change, run the server and use the app, or `curl` the API.

## Layout

| Path | Role |
| --- | --- |
| `server.js` | The whole backend: an `http` server, a JSON API, static file serving and persistence |
| `public/index.html` | Page markup: topbar (Grove logo button `#groveBtn`, `#todoBtn`, `#questBtn` and `#mindBtn` buttons, Routines menu, Archive menu, ＋ Plant button), stage (plant view + project view with stage bars `#legs`), trail section `#trail` (the Trail log; there is no chart or stats panel, removed on purpose), editor sheet `<dialog id="sheet">` |
| `public/app.js` | All frontend logic: forest backdrop (with a 20-minute day/night cycle: `skyAt`/`tickSky` set CSS variables on `.forest`; rain: each 10-minute wall-clock slot has a seeded 20% roll, never two slots in a row, `rainsIn`/`tickRain` toggle `.raining` on `.forest` for the `.rain-veil` grey and the `#rain` drops, which are one canvas drawn by `drawRain` on every screen refresh (no frame cap, on purpose: a 30 fps cap made the drops jump; their speed comes from the clock) and only while it rains or fades out (`startRain`/`stopRain`); don't go back to an element per drop, it lagged the UI), `Flask` class (SVG potion + hero animation), state, rendering, actions, event wiring |
| `public/sprite.js` | Pixel-art hero drawn from character grids (`HEAD`, `BODY`, `LEGS`) and a `PALETTE` |
| `public/style.css` | Forest/night theme |
| `data/projects.json` | **My real data.** All trackers and their history |
| `data/templates.json` | Routine definitions, edited in the app or by hand |
| `data/journal.json` | **My real notebook pages** (created on the first page) |
| `data/mindspace.json` | **My real Mind Space trees** (created on the first tree) |

## Two kinds of tracker

All live in `db.projects` and share the same base shape:
`{ id, name, createdAt, progress, history: [{ at, value, delta, note, kind? }] }`.
The kind is detected by shape: `tasks` → routine, `stages` → journey.

There used to be a third kind, the **plain project** (neither `tasks` nor `stages`, filled by hand
via `POST .../progress`). It was removed: `migratePlainProjects()` in `server.js` turns any such
record into a one-stage journey at startup (stage `s1` named after the project, share 100, history
entries given `stage/stageFrom/stageTo` so undo works) and keeps the original file as
`projects.json.before-journeys.bak`. `/progress` now only returns an error. Don't bring plain
projects back.

New trackers are planted from the **plant view** (`#empty`): shown when nothing is active, either
because nothing exists yet or via the topbar **＋ Plant** button (`openPlantView`, which remembers
`plantReturnId` for "← Back"/Esc). It has Journey / Routine cards (`plantKind`) and a name
form. Both open the **editor sheet** (`#sheet`,
`openSheet(mode, { item, name })`). The sheet edits rows; `EDITORS` in `app.js` holds
the wording and rules per mode (routine: names only, `pct: false`; journey: name + share, total exactly 100).

1. **Routine instance.** Created from a template in `data/templates.json`, one per template per
   **local calendar day** (`date: "YYYY-MM-DD"`). It is named like `Bedtime Nov 15` and carries
   `templateId`, `date` and `tasks: [{ id, name, done, doneAt }]`. Progress is **derived from
   tasks**, every task an equal share: `done / count × 100` (`taskProgress`). There is no per-task
   percent any more (it was removed on purpose; older days and hand-written templates may still
   carry `percent`, which is ignored), and no "All tasks done" button or `/complete` endpoint. Older
   days may have `completed: true`, which still counts as 100 until a task is unticked. Manual
   controls, undo and `/progress` are rejected for these.

   **Early bonus.** A template may carry `bonusBy: "HH:MM"` (local time, `parseBonusBy` in `server.js`;
   the sheet's `#sheetBonus`, routines only), copied to each day instance at start (and to today's
   instance on `PUT` with `date`, like `worth`). It is **never stored as earned**: `bonusState` in `app.js`
   compares the last task's `doneAt` (`finishedAt`) with `date` + `bonusBy`; when earned, `bonusPct` =
   30% of progress (`BONUS_RATE`) is added in `groveShare`, which `groveTotal` sums, and `groveTimeline`
   logs it at `finishedAt`. The flask itself stays at 100.

   Routines have no time limit (racing the clock was removed on purpose). Older templates may still
   carry `minutes` and older days `timer`, which are ignored; old `kind: "timer"` history entries
   still show in the Trail log.
2. **Journey.** A goal split into named stages: `stages: [{ id: "s1", name, share, progress }]`.
   Shares must add up to **exactly 100** (enforced by `stagesFromBody()` on the server and the
   sheet in the UI). Overall `progress` is **derived**: `sum(share × stage progress / 100)`
   (`journeyProgress`, same formula in `server.js` and `app.js`). The flask can't be dragged;
   ←/→ (`canFill`) act on the **selected stage**
   (`selectedStage`, `stagePick`) via `nudge()` → `commitStage()`, and each stage bar
   in `#legs` can be dragged. ↑/↓ change the selected stage. A stage update adds a history entry with
   `stage, stageName, stageFrom, stageTo`; undo restores `stageFrom`. Reshaping (`PUT .../stages`)
   keeps progress (and tasks) for stages whose `id` is sent back, logs a `kind: "reshape"` entry,
   and can't be undone. `/progress` is rejected for journeys.

   **Stage tasks.** A stage may carry `tasks: [{ id: "t1", name, done, doneAt }]` (absent when it
   has none). While it has tasks its progress is derived (`stageFromTasks`): each task is weighted by its
   optional `size` (`s`/`m`/`l`/`xl` = 1/2/3/5, `SIZES` and `sizeOf` in both files, missing = `m`, never stored as `m`),
   so progress = `Σ weight × taskFraction ÷ Σ weight × 100`. Sizes are relative on purpose (no typed percentages):
   adding, removing or resizing a task rescales the rest. The `.stask-size` pill (`data-size` → `resizeTask`, optimistic)
   steps S→M→L→XL→S, Shift-click goes back; a resize that moves the stage logs `kind: "tasks"` (no undo). Subtasks have
   no size. Hand-filling that stage is rejected (server) and disabled (UI: `stageHasTasks`, the bar can't
   be dragged). Removing the last task leaves the stage's
   progress as it was and makes it hand-filled again. A tick/untick logs `task, taskDone` on the
   history entry so undo can reverse it; adding/removing a task logs `kind: "tasks"` (only when the
   stage's progress changes) and can't be undone. In the UI the grey ＋ (`.leg-add`) opens an inline
   input (`addingTaskFor`), and only the selected stage's tasks render (`stageTasksHtml`), and only
   while it's expanded: stages start collapsed; `pickStage` selects + expands an unselected stage
   and toggles `expandedStages` (session only) on the selected one; the ＋ always expands.
   Stages, tasks and smaller tasks reorder with hover ↑/↓ arrows (`{ by }`) or hold-and-drag
   (`armHold` → `beginReorder`/`dragReorder`/`endReorder`, then `dropStage`/`dropTask` send `{ to }`,
   optimistic). Because of the hold, stage picking runs on click, not pointerdown; `renderLegs` is a
   no-op while `reorder` is active.

   **Smaller tasks (subtasks).** A stage task may carry `subtasks: [{ id: "u1", name, done, doneAt }]`
   (absent when it has none). **One level only, by design: do not add deeper nesting.** A task's
   worth is `taskFraction`: 0/1 from `done`, or the share of its subtasks done. A task with subtasks
   has its `done` derived in `stageFromTasks` (ticked when all are done) and can't be ticked directly.
   Subtask ticks log `task, sub, taskDone` so undo reverses them; adding/removing logs `kind: "tasks"`.
   In the UI each task is a line (`.stask` → `.stask-line`), subtasks are an indented `.ssubs` list,
   and the hover ＋ (`data-add-sub`) opens an inline box (`addingSubFor`; inputs use `data-for`).
   Tasks with subtasks are collapsed by default; clicking one toggles `expandedTasks` (session only,
   keyed `<journey>/<stage>/<task>`), and the ＋ expands it.

**The Grove (master bar).** Every tracker has an optional `worth` (0–1000, percent, missing = 100,
`worthOf`) for how much of the Grove bar it fills when full. Routine templates carry `worth` too and copy
it to each day instance; `PUT /api/templates/:id` with `date` also updates that day's instance if
it isn't archived. The Grove is **never stored**: `groveTotal = Σ progress × worth / 100` over all
trackers (archived count, deleted don't), `tokens = floor(total / 100)`, bar = the remainder
(`groveState` in `app.js`). Because it's derived, decreases revoke tokens with no special code. The
Grove view (`openGrove`, hash `#grove`, opened from the `#groveBtn` logo) reuses the project view in
`.grove-mode` (`state.activeId` is null, `groveOpen` is true) with `#grovePanel`, a merged-history
log (`groveTimeline` → `renderGroveTrail`). `renderGrove()` runs on every `renderTabs()`
and toasts tokens sprouting/withering by comparing with `groveSeen`. `parseWorth` in `server.js` validates it.

**Token types.** Tokens are typed: `terraform` (shovel), `recruit` (tree), `design` (blueprint),
`building` (hammer) (`TOKEN_TYPES` in both files; coins drawn by `coinSvg`). A type with
`locked: true` in `app.js` (currently all but `design`) shows as a greyed "Locked" card that can't be picked. The only stored Grove data is
an append-only log, `db.grove.picks: [{ type, at }]` in `projects.json` (loaded into `state.grove`):
**pick i is the type of token i+1**. The user picks *before* earning, and picks are never edited or
removed, so a withered token's type (and any later picks) stay locked in for the next refill. A pick is
needed (`needsPick`, shown as the `#groveAlert` ❗ on the logo and the `#grovePick` cards in the Grove view)
while `picks.length <= tokens`; earned slots without a pick show as a "?" coin. The server only checks
`slot === picks.length` (double-click/stale guard); whether a pick is allowed is up to the client,
since the Grove total is derived there. `migrateGrove()` seeded the 7 pre-type tokens at startup.

**Spending tokens (the campfire).** The 🔥 `#campfireBtn` under `#groveTokens` opens `#spendSheet`
(`openSpend` → pick type + count → `submitSpend` asks "Are you sure?" → `POST /api/grove/spends`). Every
token is worth **1 hour** whatever its type. Spends are a second append-only log,
`db.grove.spends: [{ id, type, count, at, endsAt }]` (absent on older files, so read it as `|| []`);
the server sets `endsAt = at + count h` and, like picks, only checks the `slot === spends.length` guard
(plus type and a whole count 1–24). Tokens in hand are derived (`tokenPurse` in `app.js`): typed tokens
grown per type minus spent per type, plus unchosen ones; spent coins leave `#groveTokens` and the
topbar 🪙 count. Burning timers render in `#groveFires` (`renderCampfire`, reusing `.race` styles), and
`scheduleAlarms` keeps one timeout per fire (key `fire:<id>`) that calls `ringFire` (same `playAlarm`
chime + `Notification`). The Grove trail logs spends and burn-outs. No early stop, by design.
A fire can be **paused** (⏸ on its row, `toggleFirePause` → `POST /api/grove/spends/:id/pause { paused }`):
the spend gets `pausedAt`; resuming moves `endsAt` later by the paused time, adds it to `pausedMs` and drops
`pausedAt`. `fireLeft` measures to `pausedAt` while paused, paused fires get no alarm, and the alarm key is
`fire:<id>:<endsAt>` so a resumed fire drops its old timeout. Pausing is the one edit allowed on a spend.

**Todos.** Not a tracker: a single always-there list in `db.todos` (`projects.json`, absent on older
files so the server makes it `[]` on first use): `[{ id, name, worth, createdAt, done, doneAt }]`.
The list can't be deleted or archived. Each todo's `worth` is 0–20 (default 5; 0 = counts for nothing in the Grove, `parseTodoWorth`), and a
ticked todo adds its whole worth to `groveTotal` (`todosWorth` in `app.js`). Ticking sets `doneAt`, which
moves it to the Archive section; unticking clears it. Only open todos can be removed. Any todo can be
renamed and re-worthed via the hover ✎ or by clicking its 🌳 worth tag (`todoEditing`, `todoEditWorth` chips
`data-edit-worth`, `startTodoEdit`/`finishTodoEdit`; Enter or blur saves, Esc cancels). Every
`/api/todos` write returns the whole list (`state.todos`, written via `todoWrite` on `queue`). UI: the
wooden `#todoBtn` sign before `#tabs` opens `#todoView` (`openTodoView`, hash `#todos`, `todoOpen` /
`todoReturnId` like the Grove view; `setActive` and `openGrove` call `closeTodoView`). Ticked todos
show in the Grove trail (`groveTimeline` events with `todo`).

**The Clearing was removed** (life areas you tended every few days). Don't bring it back. Its saved data,
`db.areas` in `projects.json` (`[{ id, name, emoji, every, worth, createdAt, tends: [{ id, at, note, worth, levels? }] }]`,
absent on older files), is kept as it is and is read-only: `GET /api/areas` returns it and every other `/api/areas`
call is refused. The past tends **still count in the Grove** on purpose (`groveTotal` adds `areasWorth()`, each tend
worth `tendWorth`) and still show in the Grove trail (`groveTimeline` events with `tend`). Old `area:` pins and
hidden keys on Today are just skipped.

**Quest (things to change about yourself and fulfill).** Not trackers, and they **add nothing to the Grove**: `db.quests` in
`projects.json` (absent on older files, so the server makes it `[]` on first use):
`[{ id, name, desc, createdAt, stints: [{ from, to }] }]`. `desc` is up to 1000 characters and keeps its line breaks
(`cleanDesc`). At most `MAX_PICKED` (2, in both files) are picked at a time, which the server enforces. A quest is picked
while its last stint's `to` is `null`, so a pick isn't tied to a day and lasts until it's put down. Stints are local days
(sent by the client) with both ends counted. `setPicked` keeps them from overlapping: putting a quest down on the day it
was picked drops that stint (a misclick), and picking it again on the day it was put down reopens the last one. The days
picked are never stored: `questDays` in `app.js` adds up all the stints. UI: `#questView`, hash `#quest`, `questOpen` /
`questReturnId` like the Todos view (every other open function and `setActive` call `closeQuests`). It reuses the todo
board's styles, with a pixel sword (`swordSvg`). Picked quests are the `#questSlots` cards, the rest are in `#questList`.
Writes go through `questWrite` on `queue`, and every `/api/quests` write returns the whole list. `init()` loads quests
separately, so a server that hasn't been restarted still loads everything else. The ✎ form (`questEditing`) keeps its text
across re-renders and when you leave the view; opening another one saves it. Pick and Put down ignore the second click of
a double click, since the cards move under the pointer. Descriptions only show on hover or keyboard focus: any element
with `data-quest-tip="<id>"` shows the shared `#questTip` (`showQuestTip`). On Today, `#todayQuest` (`renderTodayQuest`)
shows **only the picked names**, and is hidden when there are none. Quests aren't plan items: they can't be pinned,
cleared or scheduled.

**Today board (the home view).** `#todayView`, hash `#today`, opened by the `#todayBtn` sign (first in the
topbar) and by `init()` when the hash is empty or unknown. `todayOpen` / `todayReturnId` / `openToday` /
`closeToday` / `leaveToday` follow the Todos pattern (`setActive`, `openGrove`, `openTodoView`, `openQuests`,
`openMindSpace` call `closeToday`; views opened from Today get the return value `TODAY` and go back to it). Esc does nothing
on Today itself. It gathers everything open into three lanes, all derived on each `renderToday()` (called from
`renderTabs`): Routines (each template matched to today's instance: Start, open tasks as ticks; started
first), Journeys (one row per live journey: name and potion bar; its stages and
tasks are **not** listed on purpose, the work happens in the journey), Todos (open ones + a quick-add).
Rows show names only, no description line. Rows are items from `routineItem` / `journeyItem` / `todoItem`
and act via the existing functions, which take an optional tracker id for this
(`toggleTask(taskId, id)`, `startRoutine(tid, { stay: true })`). Clicking a row's name opens
its own view (`setActive`, `openTodoView`). The **plan**: `db.plans` in `projects.json`
(absent on older files, made `{}` on first use): `{ "YYYY-MM-DD": ["<pin key>", ...] }`, keys
`todo:<id>`, `routine:<templateId>`, `journey:<id>` (max 40 per day, 200 chars each, deduped;
older `task:`/`stage:`/`area:` pins are just skipped). The hover ✕ on a lane row (`hideFromToday`) clears it off the
board for that day only: `db.hidden` (same shape and keys, max 300), and a new day starts with nothing hidden.
Each lane ends with "↺ Bring back N cleared" (`unhideLane`). Hiding doesn't touch the plan strip. ☆
(`togglePin`) and ✕ go through `savePlan({ pins } | { hidden })`, optimistic on `queue`, whole list each time;
`state.plan = { date, pins, hidden }`, refetched by `loadPlan` when the local day changes. `resolvePin` skips
pins whose thing is gone (no server cleanup). Done pins stay in the strip, faded. `#todayCount` = pins still open.
The **day planner** (`.day-plan` aside, `renderDay`): `db.slots` (absent on older files, made `{}`):
`{ "YYYY-MM-DD": { "<pin key>": [starts] } }`, each start a half hour in hours 0–23.5 (`9.5` = 9:30), max 40 blocks per
day, sent as `savePlan({ slots })` (`state.plan.slots`, read with `hoursOf`). Older days hold whole hours (read as the :00
half) or a single number per key; the server returns it as a list. A thing can have several blocks, at most one per slot.
Every block is 30 minutes; there is no duration, on purpose. The column is 48 `.day-hour` rows (`data-hour` = the start,
`.half` on :30 rows). Rows and blocks are native HTML5 `draggable` (`wireDayDrag`, `dayDrag = { key, from }`; `renderToday` waits while a
drag is under way): a row dropped on a `.day-hour` adds a block via `scheduleAt` (also pins it), a block dropped there
moves only that block, and a block dropped on the plan strip or its ✕ removes only that block. Unpinning
(`togglePin`) drops all its blocks. `DAY_HOUR_H` in `app.js` is px per hour and must be twice the `.day-hour` height in `style.css`.

There are no topbar tabs any more: journeys and routines are opened from the `#journeysMenu` and
`#routinesMenu` dropdowns. Their rows, and the open todos in `#todoList`, reorder by hold-and-drag only (no
arrows, on purpose): `armHold` → `dropJourney` / `dropRoutine` / `dropTodo`, all through `dropItem`
(optimistic on `queue`, puts the row back on error). `{ to }` counts only the rows in that list (live journeys, all
templates, open todos); everything else keeps its place (`moveAmong` in `server.js`). The order is simply that of
`db.projects`, `templates.json` and `db.todos`. `renderJourneysMenu`, `renderRoutinesMenu` and `renderTodos`
are no-ops while `reorder` is active. Today's lanes follow these orders (routines are still grouped started
first, full journeys last) but can't be reordered there, since dragging their rows is for the day planner.

Any kind can be **archived** (`archived`, `archivedAt`). Archived trackers leave the tabs, show
in the Archive menu and are read-only until restored.

## API (all in `server.js` → `handleApi`)

```
GET    /api/projects
POST   /api/projects                     { name, worth?, stages: [{ name, share }] }   always a journey
PATCH  /api/projects/:id                 { name }
DELETE /api/projects/:id
PUT    /api/projects/:id/stages          { name?, worth?, stages: [{ id?, name, share }] }  journeys only
POST   /api/projects/:id/stages/:sid/progress  { value, note }  journeys only, stage without tasks
POST   /api/projects/:id/stages/:sid/move      { by: -1 | 1 } or { to }  reorder a stage (saved, no history entry)
POST   /api/projects/:id/stages/:sid/tasks      { name }         add a task to a stage
POST   /api/projects/:id/stages/:sid/tasks/:tid { done }         tick / untick
PATCH  /api/projects/:id/stages/:sid/tasks/:tid { name?, size? } rename (no history entry) / resize: size s|m|l|xl
DELETE /api/projects/:id/stages/:sid/tasks/:tid                  remove a task (and its subtasks)
POST   /api/projects/:id/stages/:sid/tasks/:tid/move    { by: -1 | 1 } or { to }  reorder (saved, no history entry)
POST   /api/projects/:id/stages/:sid/tasks/:tid/subtasks       { name }   add a smaller task
POST   /api/projects/:id/stages/:sid/tasks/:tid/subtasks/:uid  { done }   tick / untick
PATCH  /api/projects/:id/stages/:sid/tasks/:tid/subtasks/:uid  { name }   rename a smaller task
DELETE /api/projects/:id/stages/:sid/tasks/:tid/subtasks/:uid             remove a smaller task
POST   /api/projects/:id/stages/:sid/tasks/:tid/subtasks/:uid/move { by: -1 | 1 } or { to }  reorder a smaller task
DELETE /api/projects/:id/history/last                      undo, journeys only
POST   /api/projects/:id/tasks/:taskId   { done }          routines only
POST   /api/projects/:id/move            { to }            reorder among the live journeys (journeys only; everything else keeps its slot)
POST   /api/projects/:id/archive         { archived }
GET    /api/templates
POST   /api/templates                    { name, worth?, tasks: [{ name }] }  writes templates.json
PUT    /api/templates/:id                { name, worth?, tasks, date? }   id never changes; date = today's day to re-worth
DELETE /api/templates/:id                                  existing day instances are kept
POST   /api/templates/:id/move           { to }            reorder templates.json; returns all routines
POST   /api/templates/:id/start          { date: "YYYY-MM-DD" }  returns the existing instance if one exists
GET    /api/grove                                          { picks: [{ type, at }], spends: [{ id, type, count, at, endsAt }] }
POST   /api/grove/picks                  { type, slot }    lock in the next token type; slot must equal picks.length
POST   /api/grove/spends                 { type, count, slot }  spend tokens: a count-hour timer; slot must equal spends.length
POST   /api/grove/spends/:id/pause       { paused }        pause (bank) or resume a burning fire
GET    /api/todos                                          [{ id, name, worth, createdAt, done, doneAt }]
POST   /api/todos                        { name, worth? }  add a todo (worth 0–20, default 5); returns the list
POST   /api/todos/:id                    { done }          tick (to the archive) / untick; returns the list
PATCH  /api/todos/:id                    { name?, worth? } rename / re-worth (open or ticked); returns the list
POST   /api/todos/:id/move               { to }            reorder among the open todos; returns the list
DELETE /api/todos/:id                                      remove an open todo (ticked ones are refused)
GET    /api/areas                                          [{ id, name, emoji, every, worth, createdAt, tends }]  read-only (Clearing removed)
GET    /api/quests                                         [{ id, name, desc, createdAt, stints: [{ from, to }] }]
POST   /api/quests                       { name, desc? }   add a quest (not picked); returns the list
PATCH  /api/quests/:id                   { name?, desc? }  edit (its days stay); returns the list
DELETE /api/quests/:id                                     remove it and its days; returns the list
POST   /api/quests/:id/pick              { picked, date: "YYYY-MM-DD" }  pick (at most 2) or put down; returns the list
GET    /api/plan/:date                                     Today board for that day: { date, pins, hidden, slots } ([] / {} if none)
PUT    /api/plan/:date                   { pins?, hidden?, slots? } replace that day's pins (≤ 40), hidden keys (≤ 300) and/or timeline { key: [half-hour starts 0–23.5] } (≤ 40 blocks)
GET    /api/journal                                        notebook pages: [{ id, title, body, createdAt, updatedAt }]
POST   /api/journal                      { title }         new page
PATCH  /api/journal/:id                  { title?, body? } rename / save writing (body ≤ 200,000 chars)
DELETE /api/journal/:id                                    tear out a page
GET    /api/mindspace                                      Mind Space trees: [{ id, rev, name, color, createdAt, updatedAt, nodes, links }]
POST   /api/mindspace                    { name, color }   new tree (color is #rrggbb); returns it
PUT    /api/mindspace/:id                { rev, name?, color?, nodes?, links? }  save a tree; rev must match (else 409); returns it with rev + 1
DELETE /api/mindspace/:id                                  remove a tree
POST   /api/mindspace/:id/move           { to }            reorder the trees (no rev change); returns { order: [ids] }
```

**Mind Space.** For organizing thoughts only: **never connect it to Today, the plan, the Grove or trackers.**
It lives apart in `data/mindspace.json` (`{ trees: [...] }`) with its own `loadMind`/`saveMind` (same tmp +
rename queue, same exit-if-unreadable rule). A tree has `nodes: [{ id, kind, name, x, y, count? }]` (`x, y` is the
middle of its box, in px from the middle of the sky; the name may be empty; max 300 × 200 chars; ids come from the client) and
`links: [{ a, b, to }]` (`cleanLinks` drops dangling, self and repeated ones, and sets `to` to `b` when it isn't `a` or `b`).
`to` is a link's **direction**, and **every link has one** (no undirected links, on purpose): new links point at `b`
(where they were dragged to), older ones saved without `to` get `b` in memory at startup (`loadMind`), and the client
reads it with `dirOf`. It's shown only while you hover a shape: every link into or out of it
gets one still, lit chevron in its middle (`CHEVRON`, drawn `ARROW_SIZE` times bigger, none on links under `ARROW_MIN` px)
pointing towards `to`. Travelling spots of light, a row of chevrons along the whole link, blinking (in a wave or all together),
an arrow at the head end, and a tree-wide timed sequence (from roots, fan-ins arriving together) were all tried and removed on
purpose. `hoverMind` (sky `pointerover` / `pointerleave`, not during link, pan or seed drags) sets `mind.hover`; `drawFlow`
(called from `drawMindLinks`) puts `.mind-arrows` groups in `#mindFlow` (between the lines and the shapes). The selected link gets `#mindLinkBar` over its middle: `#mindTurn` (or A) runs `turnLink`,
which only flips it between `a` and `b`; its icon (`TURN_SVG`) is an arrow rotated to point the way it will go. `#mindCut` cuts the link. UI: `#mindBtn` opens
`#mindView`, hash `#mind`, with `mindOpen` / `mindReturnId` like the Todos view (every other open function and
`setActive` call `closeMindSpace`). It's `position: fixed` under the topbar (`--mind-top`). State is `mind` in
`app.js`, not `state`, and is loaded on first open, not in `init()`. Changes are applied to `mind.trees` first;
then `saveTree(id)` sends the **whole tree** on `queue`, as it is when its turn comes (`mind.dirty`). `rev` guards
against stale windows: on a 409 or 400, `reloadTrees` takes the server's version. If the server can't be reached,
it keeps the change and retries every 5 s. Undo (⌘Z) covers thoughts and links, per tree, this session only:
call `rememberTree(t)` **before** changing `nodes` or `links`. All drags go through `mind.drag` (`pan` / `node` /
`link` / `seed`; `startMindDrag` → `moveMindDrag` → `dropMindDrag`, or `cancelMindDrag` on Esc) on window
listeners. Don't use pointer capture or redraw on select (`selectMind` only toggles classes), or double-clicks
miss their element. `drawMindLinks` draws lines under the rectangles (`#mindLinks`) and stars on top
(`#mindJoints`), using `mind.sizes` measured in `renderThoughts`. Pan and zoom (`mind.views`) and undo aren't
saved; the last open tree is kept in localStorage (`MIND_LAST`). `wheelMindNames` moves one tree per swipe and ignores
trackpad momentum. The names reorder by hold-and-drag (`armHold` with `horizontal`, → `dropTree`, optimistic on `queue`);
the order is that of `mind.trees` / the file, and `renderMindNames` is a no-op while `reorder` is active. The colour is `--mind` (`tintMind`), and `--lit` is its lighter shade, so dark colours still show.
The backdrop is two canvases that don't animate on their own: a 400×200 nebula, built once and only recoloured,
and the stars, redrawn on resize.
**Kinds:** `MIND_KINDS` (in both files) sets each node's shape: `trigger` rectangle, `emotion` triangle, `thought`
oval, `counterthought` octagon, `action` hexagon, `counteraction` parallelogram, `need` diamond, `consequence` pentagon. Older nodes have no `kind`: always read it with `kindOf` (missing = trigger). The code calls
every node a "thought"; in UI text, "thought" is only the oval and "shape" means any of them. `pts` are a shape's
corners in % of its box (none for the oval). They draw the triangle, octagon, hexagon, parallelogram, diamond and pentagon (`mindShape`, an SVG behind the
name; the rectangle and oval are CSS) and tell `thoughtEdge` where links meet the outline, so a new shape must be
convex and contain its box's middle. CSS grid shares (`.k-*`) keep names inside their shapes. The empty corners
around those six ignore the pointer. Kind names show on hover via `data-tip` (CSS `::before`) on the `#mindSeeds` dock only; shapes in the sky have no kind label, on purpose. `mind.kind`
(session only, lit in `#mindSeeds`) is the kind used last: double-clicks use it. A link star dropped anywhere but on
another shape adds nothing (making a new linked shape that way was removed on purpose).
Kinds with `bright: true` in `app.js` (counterthought and counteraction) always have a brighter outline, and so does
every link on them (`--bright`, and the `bright` class on their nodes, dock icons, links and joints). They must stay
brighter when hovered or selected. The outline styles only cover shapes drawn by `mindShape`.
**Counts:** there is no counter any more (the ＋ was removed on purpose). Older nodes may carry `count`; the server
still keeps it (capped at `MAX_MIND_COUNT`) so saved values aren't lost, and the app ignores it.

**The notebook (journal).** Kept apart from trackers in `data/journal.json` (`{ pages: [...] }`),
with its own `loadJournal`/`saveJournal` (same tmp + rename queue, same exit-if-unreadable rule).
UI: the topbar **Notebook** button opens `<dialog id="journal">`: binder list `#nbList` on the
left, page (`#nbTitle`, `#nbBody`) on the right. Edits autosave after 700 ms (`journalEdited` →
`flushJournal`, chained on `queue`), on switching pages, closing, Cmd/Ctrl+S, and `pagehide`
(keepalive fetch). State is `nb` in `app.js`, not `state`.

Errors come back as `{ error: "message" }`. The frontend shows that message in a toast, so write
error text for me to read.

## Data and persistence rules

- `data/projects.json` is loaded once at startup into memory (`db`). Every change calls
  `saveDb()`, which writes through a serialized promise queue to a `.tmp` file and then renames it
  (an atomic swap). Preserve this pattern.
- If `projects.json` exists but can't be parsed, the server **exits rather than overwriting it**.
  Do not weaken this.
- Because the server holds data in memory, **hand edits to `projects.json` only stick if the
  server is stopped**.
- `templates.json` is the opposite: it is re-read on every `/api/templates` request, so edits show
  up without a restart. It is created with default routines on first start. Templates are
  validated by `loadTemplates()`: each needs a `name` and a non-empty `tasks` list, and each task
  needs a `name` (an old `percent` is ignored). The `id` falls back to a slug of
  the name and must stay stable, since it links a day's instance to its template.
- Routines can be edited **in the app** (editor sheet: plant, edit via ✎ in the Routines menu,
  delete) **or by hand** in the JSON file. App writes go through `editTemplatesFile()`: re-read the
  file, change the raw list, write `.tmp` then rename, serialized on `templatesQueue`. It keeps
  extra hand-written fields, writes one task per line (`templatesJson`), and refuses to touch a file
  it can't parse. Writes from the app are validated by `routineFromBody()` (names only). Editing a routine doesn't change day instances that already exist.
- Never delete, reset or rewrite `data/*.json` without asking. It is my real history.
- Names are trimmed, collapsed and capped at 60 characters; notes are capped at 280
  (`cleanName` / `cleanNote`). Progress values are rounded to one decimal (`round1`).

## Frontend conventions

- `state = { projects, templates, activeId }` is the single source of truth. After any API call,
  `replaceProject(updated)` and then re-render (`renderTabs`, `renderProjectChrome`,
  `renderJourney`). `applyUpdate()` does all of that and also plays the fill animation.
- Progress writes are chained on a module-level `queue` promise so they hit the server in order.
  Use it for any new mutating action.
- Stage fills are optimistic: the bars and flask move first, then reconcile or roll back on error.
- Rendering is template strings assigned to `innerHTML`. **Always pass user text through
  `esc()`.**
- The potion colour comes from `STOPS` and `colorAt(f)` and is mirrored to the `--potion` CSS
  variable. Reuse these instead of adding new colours.
- `canFill(p)` controls whether ←/→ fill the selected stage (journey, not archived). There is no
  manual-controls bar (+/−, note, Set to, Undo); it was removed on purpose. The flask itself
  is never dragged.
- The active tracker is reflected in the URL hash (`#<id>`).
- The UI copy uses forest wording: trackers are "planted", the progress bar is a "potion", the
  history is the "Trail log", and "tended" means updated. Keep new copy in that voice.

## When changing things

- **Edit files with the Edit tool (or Write for new files), never with shell commands.** Don't
  change files with `python`, `sed`, `awk`, `perl`, heredocs or `echo >`, even when many edits
  would be faster batched into one script. I want each change as its own reviewable diff, and file
  edits made through Bash bypass my "Edit automatically" setting and ask for approval anyway.
  Reading and searching with shell commands (`grep`, `cat`) is fine.

- To stop the dev server, run `./scripts/stop-server.sh`. Don't kill processes any other way.
- Run each check as its own command; don't chain them with && or ;.
- Use the Read and Grep tools to search files, not grep/sed in Bash.

- Update `README.md` when behaviour or the templates format changes.
- If you add a field to projects, existing records in `projects.json` won't have it, so handle
  `undefined` gracefully (as the code already does for `archived` and `tasks`).
- The topbar is nearly full. Below 1600px its buttons sit closer together, and below 1430px they drop their icons
  (`style.css`). If you add a button, check that the two groups don't overlap at 1280 and 1440px with counts showing.
- Check changes at laptop window sizes. The existing small-screen handling (`Flask.layout()`)
  can stay, but it only matters for a narrow browser
  window, not phones.
