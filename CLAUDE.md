# CLAUDE.md

## What this project is

**Grove** is a personal, forest-themed progress tracker that runs locally on my laptop. I use it to
enter **projects** (long-running goals like a thesis) and **daily routines** (checklists like
"Get out of bed" or "Bedtime"), then track my progress on them through the day. Each tracker is
shown as a potion flask that fills from 0 to 100%, with a pixel-art hero walking along the top.

It is a single-user app. It has no accounts, no cloud and no build step.

**It runs on my Mac and is mostly used in a desktop browser on that Mac.** Design and
test for a laptop screen with a mouse/trackpad and keyboard. I also sometimes **view it from my phone over
Tailscale** (the phone is on my tailnet with the Mac that hosts the server). The phone is for looking at things,
not editing them. Mobile layouts and touch support are not a priority unless I ask. So far the only
phone-specific part is the view-only Mind Space (see Mind Space below).

## Running it

```bash
npm start            # = node server.js → http://localhost:4321
PORT=5000 npm start  # different port
GROVE_DATA_DIR=/some/dir npm start  # keep the data files somewhere else
```

- **Editions.** `npm start` runs the **public** edition (what users clone); `npm run start:me`
  (`GROVE_EDITION=personal`) runs mine. `EDITION`/`PERSONAL` in `server.js`; the page asks `GET /api/edition`
  in `init()` and `applyEdition()` sets `EDITION`, `TOKEN_TYPES` and `body.edition-public` (a server without
  the endpoint counts as personal). Public: no Rookery (`/api/letters` refused, `#rookeryBtn` hidden,
  `openRookery` goes to the Grove, `lettersWorth` is 0) and one token type, `reward` 🎂 (`REWARD_TOKENS`; no
  picking: `tokenTypeAt` is always `reward`, `needsPick` false, `/api/grove/picks` refused). Personal keeps
  `PERSONAL_TOKENS` and everything else as it was. **Any new personal-only feature must be gated the same way.**
  Users clone the `release` branch; I ship by updating it to `main` (`git push origin main:release`).
- Needs Node 18+. **There are no dependencies.** Keep it that way: use only Node built-ins on the
  server and vanilla JS (ES modules) in the browser, with no bundler or framework.
- The server binds to `127.0.0.1` only.
- No test suite or linter exists. To check a change, run the server and use the app, or `curl` the API.

## Layout

| Path | Role |
| --- | --- |
| `server.js` | The whole backend: an `http` server, a JSON API, static file serving and persistence |
| `public/index.html` | Page markup: topbar (Grove logo button `#groveBtn`, `#todoBtn`, `#questBtn`, `#rookeryBtn`, `#mindBtn` and `#vaultBtn` buttons, Routines menu, Archive menu; the ＋ Plant button was removed on purpose), stage (plant view + project view with stage bars `#legs`; there is no Trail log, chart or stats panel, all removed on purpose: history is still stored for undo and the Grove total, just not shown), editor sheet `<dialog id="sheet">` |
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
because nothing exists yet or via **＋ New journey** in the Journeys menu (`openPlantView`, which remembers
`plantReturnId` for "← Back"/Esc). It has Journey / Routine cards (`plantKind`) and a name
form. Both open the **editor sheet** (`#sheet`,
`openSheet(mode, { item, name })`). The sheet edits rows; `EDITORS` in `app.js` holds
the wording and rules per mode (routine: names only, `sized: false`; journey: name + size, `sized: true`).

1. **Routine instance.** Created from a template in `data/templates.json`, one per template per
   **local calendar day** (`date: "YYYY-MM-DD"`). It is named like `Bedtime Nov 15` and carries
   `templateId`, `date` and `tasks: [{ id, name, done, doneAt }]`. Progress is **derived from
   tasks**, every task an equal share: `done / count × 100` (`taskProgress`). There is no per-task
   percent any more (it was removed on purpose; older days and hand-written templates may still
   carry `percent`, which is ignored), and no "All tasks done" button or `/complete` endpoint. Older
   days may have `completed: true`, which still counts as 100 until a task is unticked. Manual
   controls, undo and `/progress` are rejected for these.

   **The early bonus was removed on purpose** (finish before a `bonusBy` time for +30% in the Grove). Don't
   bring it back. Older templates and day instances may still carry `bonusBy`; it is ignored, and saving a
   routine from the app drops it from `templates.json`.

   Routines have no time limit (racing the clock was removed on purpose). Older templates may still
   carry `minutes` and older days `timer`, which are ignored, and old `kind: "timer"` history entries
   are kept as they are.
2. **Journey.** A goal split into named stages: `stages: [{ id: "s1", name, size?, share, progress }]`.
   Shares add up to **exactly 100** and are **never typed**: each stage has a `size` like stage tasks
   (`s`/`m`/`l`/`xl`, missing = `m`, never stored as `m`), and `stagesFromBody()` sets `share` from the
   sizes with `sharesOf` (in both files: weight ÷ all weights, rounded down to tenths, leftover tenths
   by largest remainder). The sheet shows a S/M/L/XL picker per stage (`.te-size`, `pickRowSize`) with
   its live share and the split as one bar (`#sheetTotal`); typed percentages and Split evenly were
   removed on purpose. `share` is still stored and is what progress uses, so journeys saved before
   sizes keep their typed shares until reshaped; the sheet opens those at the nearest sizes
   (`guessSize`, `sheet.guessed` shows a note). Overall `progress` is **derived**: `sum(share × stage progress / 100)`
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
   Stages, tasks and smaller tasks reorder by hold-and-drag only (their hover ↑/↓ arrows were removed
   on purpose; the server still accepts `{ by }`)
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
`.grove-mode` (`state.activeId` is null, `groveOpen` is true) with `#grovePanel` (no history log, on purpose). `renderGrove()` runs on every `renderTabs()`
and toasts tokens sprouting/withering by comparing with `groveSeen`. `parseWorth` in `server.js` validates it.

**The guide.** The book with a ? (`#guideBtn`, shown only in `.grove-mode`) runs a step-through tour: `#guide`
dims the page around `#guideSpot`, `#guideArrow` points at the lit element and `#guideCard` explains it
(`GUIDE_STEPS`, each with selectors in `at`, the first one on screen wins; steps with none showing, like the
Rookery in the public edition, are left out). `placeGuide` puts the card below, above or beside the target.
← → / Esc work through `guideKey` (capture, so Esc doesn't leave the Grove). The public edition opens it on
its own the first time the Grove view shows in an install (`autoGuide`). The mark is kept by the server, not
the browser, so a fresh clone shows it again: `db.guideSeenAt` in `projects.json`, read as `guideSeen` from
`GET /api/edition` (missing = seen) and set by `POST /api/guide/seen` when the guide opens (either edition).
If you add a topbar button or a Grove panel part, add a step for it.

**Token types.** Tokens are typed: `terraform` (shovel), `recruit` (tree), `design` (blueprint),
`building` (hammer) (`TOKEN_TYPES` in both files; coins drawn by `coinSvg`). A type with
`locked: true` in `app.js` (currently all but `design`) shows as a greyed "Locked" card that can't be picked. The only stored Grove data is
an append-only log, `db.grove.picks: [{ type, at }]` in `projects.json` (loaded into `state.grove`):
**pick i is the type of token i+1**. The user picks *before* earning, and picks are never edited or
removed, so a withered token's type (and any later picks) stay locked in for the next refill. A pick is
needed (`needsPick`, shown as the `#groveAlert` ❗ on the logo and the `#grovePick` cards in the Grove view)
while `picks.length <= tokens`; earned slots without a pick show as a "?" coin. The server only checks
`slot === picks.length` (double-click/stale guard); whether a pick is allowed is up to the client,
since the Grove total is derived there. `migrateGrove()` gives a file without picks an empty log at startup
(it once seeded the 7 pre-type tokens; a fresh install now starts with none, on purpose).

**Spending tokens (the campfire).** The 🔥 `#campfireBtn` under `#groveTokens` opens `#spendSheet`
(`openSpend` → pick type + count → `submitSpend` asks "Are you sure?" → `POST /api/grove/spends`). Every
token is worth **1 hour** whatever its type. Spends are a second append-only log,
`db.grove.spends: [{ id, type, count, at, endsAt }]` (absent on older files, so read it as `|| []`);
the server sets `endsAt = at + count h` and, like picks, only checks the `slot === spends.length` guard
(plus type and a whole count 1–24). Tokens in hand are derived (`tokenPurse` in `app.js`): typed tokens
grown per type minus spent per type, plus unchosen ones; spent coins leave `#groveTokens` and the
topbar 🪙 count. Burning timers render in `#groveFires` (`renderCampfire`, reusing `.race` styles), and
`scheduleAlarms` keeps one timeout per fire (key `fire:<id>`) that calls `ringFire` (same `playAlarm`
chime + `Notification`). No early stop, by design.
A fire can be **paused** (⏸ on its row, `toggleFirePause` → `POST /api/grove/spends/:id/pause { paused }`):
the spend gets `pausedAt`; resuming moves `endsAt` later by the paused time, adds it to `pausedMs` and drops
`pausedAt`. `fireLeft` measures to `pausedAt` while paused, paused fires get no alarm, and the alarm key is
`fire:<id>:<endsAt>` so a resumed fire drops its old timeout. Pausing is the one edit allowed on a spend.
There is no owl debt for now (see Tree Vault), so every new spend is a fire.

**Todos.** Not a tracker: a single always-there list in `db.todos` (`projects.json`, absent on older
files so the server makes it `[]` on first use): `[{ id, name, worth, createdAt, done, doneAt }]`.
The list can't be deleted or archived. Each todo's `worth` is 0–20 (default 5; 0 = counts for nothing in the Grove, `parseTodoWorth`), and a
ticked todo adds its whole worth to `groveTotal` (`todosWorth` in `app.js`). Ticking sets `doneAt`, which
moves it to the Archive section; unticking clears it. Only open todos can be removed. Any todo can be
renamed and re-worthed via the hover ✎ or by clicking its 🌳 worth tag (`todoEditing`, `todoEditWorth` chips
`data-edit-worth`, `startTodoEdit`/`finishTodoEdit`; Enter or blur saves, Esc cancels). Every
`/api/todos` write returns the whole list (`state.todos`, written via `todoWrite` on `queue`). UI: the
wooden `#todoBtn` sign before `#tabs` opens `#todoView` (`openTodoView`, hash `#todos`, `todoOpen` /
`todoReturnId` like the Grove view; `setActive` and `openGrove` call `closeTodoView`).

**The Clearing was removed** (life areas you tended every few days). Don't bring it back. Its saved data,
`db.areas` in `projects.json` (`[{ id, name, emoji, every, worth, createdAt, tends: [{ id, at, note, worth, levels? }] }]`,
absent on older files), is kept as it is and is read-only: `GET /api/areas` returns it and every other `/api/areas`
call is refused. The past tends **still count in the Grove** on purpose (`groveTotal` adds `areasWorth()`, each tend
worth `tendWorth`).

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
with `data-quest-tip="<id>"` shows the shared `#questTip` (`showQuestTip`). The Tree Vault's header pins **only the
picked names** (`#vaultQuest`, `renderVaultQuest`, called from `renderVault`) between the title and the week arrows,
hidden when there are none. Clicking a name there opens the Quest view. Quests can't be booked in the Tree Vault.

**The Rookery (job applications).** Not a tracker: `db.letters` in `projects.json` (absent on older files, so the
server makes it `[]` on first use): `[{ id, company, position, note, worth, sentAt }]`. A raven's roost: each
application is a sealed letter to a keep (company) for a post (position). `company` and `position` go through
`cleanName` (both required), `note` through `cleanNote` (optional), and `sentAt` is set by the server. Each letter
stores `worth` = `LETTER_WORTH` (5, in both files) when sent, so changing the rate never rewrites old letters
(read with `letterWorth`, missing = 5). Every letter adds its worth to `groveTotal` (`lettersWorth`). **Kept simple on
purpose**: send and take back only (no edit, statuses or follow-ups). UI: `#rookeryView` (hash `#rookery`,
`rookeryOpen` / `rookeryReturnId` like Quest; every other open function and `setActive` call `closeRookery`), reusing
the todo board with a `.rookery` look (dark pine board, parchment, wax seals, pixel raven `ravenSvg`). Writes go
through `letterWrite` on `queue`; every `/api/letters` write returns the whole list. `init()` loads letters
separately, like quests. `#rookeryCount` on the topbar button shows how many were sent.

**The Today board was removed** (lanes of everything open, a pinned day plan and a half-hour day planner). The Tree
Vault is the scheduler now. Don't bring Today back. Its saved data, `db.plans`, `db.hidden` and `db.slots` in
`projects.json`, is left in the file as it is; nothing reads it and there is no `/api/plan` any more.

There are no topbar tabs any more: journeys and routines are opened from the `#journeysMenu` and
`#routinesMenu` dropdowns. Their rows, and the open todos in `#todoList`, reorder by hold-and-drag only (no
arrows, on purpose): `armHold` → `dropJourney` / `dropRoutine` / `dropTodo`, all through `dropItem`
(optimistic on `queue`, puts the row back on error). `{ to }` counts only the rows in that list (live journeys, all
templates, open todos); everything else keeps its place (`moveAmong` in `server.js`). The order is simply that of
`db.projects`, `templates.json` and `db.todos`. `renderJourneysMenu`, `renderRoutinesMenu` and `renderTodos`
are no-ops while `reorder` is active. The Tree Vault's ledger follows these orders but can't be reordered there,
since dragging its names is for booking them.

Any kind can be **archived** (`archived`, `archivedAt`). Archived trackers leave the tabs, show
in the Archive menu and are read-only until restored.

## API (all in `server.js` → `handleApi`)

```
GET    /api/projects
POST   /api/projects                     { name, worth?, stages: [{ name, size? }] }   always a journey; size s|m|l|xl sets the shares
PATCH  /api/projects/:id                 { name }
DELETE /api/projects/:id
PUT    /api/projects/:id/stages          { name?, worth?, stages: [{ id?, name, size? }] }  journeys only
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
GET    /api/edition                                        { edition: 'public' | 'personal', guideSeen }
POST   /api/guide/seen                                     mark the guide as shown in this install (db.guideSeenAt)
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
GET    /api/letters                                        Rookery: [{ id, company, position, note, worth, sentAt }]
POST   /api/letters                      { company, position, note? }  send a letter (worth 5%, dated now); returns the list
DELETE /api/letters/:id                                    take a letter back; returns the list
GET    /api/journal                                        notebook pages: [{ id, title, body, createdAt, updatedAt }]
POST   /api/journal                      { title }         new page
PATCH  /api/journal/:id                  { title?, body? } rename / save writing (body ≤ 200,000 chars)
DELETE /api/journal/:id                                    tear out a page
GET    /api/mindspace                                      Mind Space trees: [{ id, rev, name, color, createdAt, updatedAt, nodes, links }]
POST   /api/mindspace                    { name, color }   new tree (color is #rrggbb); returns it
PUT    /api/mindspace/:id                { rev, name?, color?, nodes?, links? }  save a tree; rev must match (else 409); returns it with rev + 1
DELETE /api/mindspace/:id                                  remove a tree
POST   /api/mindspace/:id/move           { to }            reorder the trees (no rev change); returns { order: [ids] }
GET    /api/vault/:week                                    Tree Vault week (week = its Sunday): { week, blocks, before: { week, blocks } } (before = the week before's binned Saturday blocks)
PUT    /api/vault/:week                  { blocks }        replace that week's blocks [{ id, key, day 0–6, start, end, over?, binned?, name? }] (name required when key is "event") (≤ 200, within 7–23, on quarter hours, end + over ≤ 23); any block may change, past ones too
```

**Tree Vault.** **Only a scheduler, on purpose.** It was restarted (Dec 2026): the reports (Started / Done / Skipped
card, `db.vaultDid`, `PUT .../did`), the chain and ripple that pushed blocks, the time's-up chimes and nags, the cost
text and `closeTodoBlocks` were all removed on purpose, because a rigid always-report calendar didn't work for the
user. **Don't bring them back.** Nothing moves on its own and nothing rings; the user comes back when they want to and
marks overruns by hand (red handle), drags later blocks themselves, and bins what they let go. Older files may still
hold `db.vaultDid`; nothing reads or writes it. The owl lending out time is an idea for later, not built.
Data: `db.vault` in `projects.json` (absent on
older files, made `{}` on first use): `{ "<Sunday YYYY-MM-DD>": [{ id, key, day, start, end, over?, binned? }] }`. Weeks are **dated**
(each real week its own list), keys point at things (`routine:<templateId>` / `journey:<id>` / `todo:<id>`, read with
`thingOf`, which gives `{ key, lane, icon, label }`; blocks whose thing is gone are skipped, not cleaned up), `day` 0 (Sunday) to 6, `start`/`end` hours on the quarter hour
(`VAULT_STEP` = 4 in both files, `vaultSnap` in `app.js`) with `7 ≤ start < end ≤ 23`. **The night (11 PM to 7 AM) is off-limits on every day, on purpose**: `VAULT_WAKE` /
`VAULT_SLEEP` (in both files) bound every block. The server refuses blocks in it. The client clamps drops, moves
and stretches to the waking hours, shades it in each column (`.vault-night`), and clips loaded blocks
with `vaultAwake` so an older week can always be saved. Ids come from the client (`vaultId`).
**It is not the start view any more**: `init()` opens the **Grove** view (`openGrove`) when the hash is empty, `#grove`
or unknown, and so does an empty hash later; only `#vault` opens the Tree Vault. Views opened from the Tree Vault still
get the return value `HOME` (which means the Tree Vault) and go back to it (`leaveGrove`, `leaveTodos`, `leaveQuests`,
`leaveMindSpace`, `leavePlantView`). UI: `#vaultView`, hash `#vault`, `vaultOpen` /
`vaultReturnId` like the Mind Space (every other open function and `setActive` call `closeVault`), `position: fixed`
under the topbar (`--vault-top`, `layoutVault`). It has its own look (heartwood, lantern, brass, parchment), not the
forest theme. State is `vault` in `app.js`, not `state`. `loadVault(week)` / `saveVault(blocks)` send the whole week on
`queue`, optimistically, reloading on error. The ledger `#vaultShelf` (routines, live journeys, open todos, names only)
and blocks use native HTML5 drag (`wireVault`): a name dropped on a day adds a 1-hour block at the quarter hour under
the pointer, a block dropped on a day moves it (keeping its length and red overrun), a block dropped on the Neglected
bin is binned, one dropped on the rest of the ledger is removed, and `.vault-ghost` previews the landing. Stretching uses pointer events on `.vault-grip` (`startVaultResize`, window
listeners, Esc puts it back). `renderVault` is a no-op while `vault.drag` is set. Overlaps share the day's width
(`packVaultDay`). `VAULT_HOUR_H` in `app.js` must equal `--vault-hour` in `style.css` (96 px, so a 15-minute block is 24 px and
still fits one line of text; blocks under `VAULT_SHORT` (30 min) get `.short`, name and time on one line). There is no "Copy last week"
and no help text under the ledger's title: both were removed on purpose.
**Events.** The ledger's top section (Events, first in `VAULT_LANES`) holds one chip, **New event**, with key `event`
(`VAULT_EVENT`, in both files). An event block points at nothing: it carries its own `name` (`cleanName`, required by
the server for `key: "event"`, dropped from other blocks) and is drawn by `eventThing` (lane `events`, ✦, its own
plum `--lane`). Dropped on a day it is added **locally, unnamed and unsaved**, with an inline `.vault-name-input` in
place of its name (`vault.naming` = its id, typed text in `vault.draft` so redraws keep it; the block isn't draggable
meanwhile). Enter or leaving the box keeps the name (`finishVaultName(true)`), Esc lets it go (and doesn't leave the
vault); one left unnamed is taken away. `saveVault` never sends unnamed events. Double-click an event to rename it
(`renameVaultEvent`; empty keeps the old name). The blur check is deferred on purpose: a redraw removes the focused
box mid-draw, which can fire `focusout` there. Events add nothing to the Grove. Unbinning keeps the name.
**Meal colour.** Lunch and Dinner (`VAULT_MEALS`, keys `routine:lunch` / `routine:dinner`) get `.meal`
(`vaultTint`), a blue `--lane` of their own, on their blocks and their ledger chips. The ledger lists them
in their own Meals section (☀ like routines, no plate icon on purpose) above Routines (`VAULT_LANES`, left out when empty); their keys are still `routine:`.
**Intro.** The first `openVault` in a tab (`takeIntro(VAULT_INTRO)`, flag `grove.vault.intro` in sessionStorage, shared
with the Mind Space's `takeIntro`; skipped under reduced motion),
runs `playVaultIntro`: a `.vault-intro` overlay holding `forestCopy()` (the sky as it is now, no rain) and a huge tree
(`vaultTreeSvg`, a 1200 × 900 drawing in `.vi-tree` scaled by `--k` to the view's height; its top is lost above the
topbar, only branches and leaf clumps from `viLeaves` show). At its foot is a round doorway (`VI_DOOR`): an HTML
`.vi-door` (signed "Tree Vault", with a brass `.vi-knocker`) over the dark `.vi-dark`, clipped round with `perspective`.
Web Animations: three knocks (`KNOCKS`: knocker swings, doorway jolts, a `.vi-knock` ring, a few `.vi-leaf` fall), the
door swings in (`rotateY`, hinge on the left, darkened by `.vi-door-shade`'s opacity), then `.vi-scene` (forest + tree)
grows only to `SCENE_GROW` (3) around the doorway while `.vi-iris`, a black disc drawn at full size and scaled down to
the doorway, grows with it (same sampled curve, `sceneAt` / `irisAt`) and then on until it covers the view; the overlay
then fades out on the vault. **Keep it cheap, or it stutters:** an earlier version scaled the whole overlay ~13× with the
forest's twinkling stars, fireflies and mist still running and big `filter`s on the tree, all repainted magnified every
frame. So the forest copy is held still (`animation: none`, no fireflies), nothing in `.vi-scene` carries a big or
animated `filter` (darken with an opacity layer), and nothing is scaled past `SCENE_GROW`. The week loads meanwhile. `.intro` on `#vaultView`, click/key skip and
`closeVault` → `vaultIntro.stop` work like the Mind Space's.
**One day on its own.** Each date in `#vaultDays` is a button (`data-focus-day`): clicking it zooms into that day
(`focusVaultDay`, `vault.focus` 0–6, session only, reset to the week by `openVault`), clicking it again or Esc
(`escVault`) zooms back out. Only that column is drawn, but it keeps its `data-day`, so drags are unchanged. `.focused` on `#vaultView` and `--vault-cols` (7 or 1) size the grid and the now line. While
focused, ‹ › step a day (`stepVault`, loading the next week when crossing Saturday/Sunday) and This week reads Today.
**No frozen past.** Every block can be added, moved, stretched or taken off at any time, past ones too: the lock on
blocks whose time had come was removed on purpose (server and client). Clicking a block does nothing.
`tickVault` only moves the now line every 30 s (and redraws once a new day starts, `vault.today`).
**The red handle (overrun).** A block's optional `over` (hours on the quarter hour, `overOf`, `end + over ≤ 23`) is
how far it ran over, set by hand when the user comes back. It hangs under the block as a red `.vault-overrun` stretch
(`data-over-of`), and the block gets `.overran` (square bottom corners) and a red `+45 min` in its time line
(`vaultOverLabel`). The red handle `.vault-overgrip` (`data-overgrip`) is **apart from the plan grip on purpose**: a
small red tab at the block's bottom right (on hover) when it has no overrun, or at the foot of its red stretch.
`startVaultResize(e, el, mode)`: `'plan'` (`.vault-grip`) moves the planned end and keeps `over` (cut to fit by 11 PM),
`'over'` sets `over` (dragged back to the end drops it). **Nothing else moves**: `packVaultDay` and `vaultRest` use the
block's tail (`vaultTail` = `end + over`), so a red stretch running into the next block shares the width with it
(the clash shows side by side) and eats rest; the user drags the later blocks down themselves. `vaultAwake` clips
`over` too.
**Rest.** `vaultRest(day, blocks)` = gaps of `VAULT_REST_MIN` (15) or more between a day's blocks (tails included)
(`.vault-rest`, only on days with blocks, `pointer-events: none`).
**The Neglected bin** (`#vaultBin`, `.vault-bin`, `vaultBinHtml`), pinned (sticky) to the ledger's bottom: a block
dropped on it gets `binned: true` (`binVaultBlock`), leaves the grid (and packing and rest) but keeps its day and
times. It lists **today and yesterday** while this week is in view, the day on its own and the day before while one
is zoomed in, or the whole week (newest day first) for another week. Yesterday on a Sunday comes from the week
before: `GET` returns it as `before` (`vault.before`), and changing it goes through `editOtherWeek` (fetch that week,
change, PUT). Bin rows (`.vault-binned`, `data-bin-id` / `data-bin-week`) drag onto a day (`kind: 'unbin'`,
`unbinVaultBlock`: planned there again, length kept, `binned` and `over` dropped; from the week before it becomes a
new block here) or are thrown out with their ✕ (`dropBinned`).
**No loans.** 🦉 Ask the owl for more (borrowing 15/30/60 minutes from the rest after a block or from a later block
given up for it, `db.vaultLoans` / `db.vaultGive`, `POST .../loan`) was removed on purpose. Older files may still hold
empty `vaultLoans` / `vaultGive` maps; nothing reads them.
**No token cost for now.** Stolen time used to be owed to the owl in Grove tokens (owl debt: `vaultOwl`,
`stolenTokens`, `#owlDebt` with Pay, `debt: true` spends, and the campfire locked while owed). It was removed for now;
the user will add it back.
**No day verdict.** The owl's per-day judgement (`vaultVerdict`, kept / going / broken, shown as a ✓ / … / ✗
`.vault-verdict` mark by each day's name) was removed on purpose, code and all. There is no line of owl text under the Tree Vault title (`#vaultSay` was removed on purpose).

**Mind Space.** For organizing thoughts only: **never connect it to the Tree Vault, the Grove or trackers.**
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
it keeps the change and retries every 5 s. **Intro:** the first `openMindSpace` in a tab (`takeIntro(MIND_INTRO)`, flag
`grove.mind.intro` in sessionStorage, so a reload doesn't replay it; skipped under reduced motion) runs
`playMindIntro`: a `.mind-intro` overlay holding a clone of `.forest` forced to night (`forestCopy(INTRO_NIGHT)`, no rain,
ids stripped), a hill (`MOUND_SVG`) and a telescope (`TELESCOPE_SVG`, `.mi-tube` tilts up), then a Web Animations pan:
the overlay sinks by the view's height while only `.mind-backdrop` comes down from above, an empty space washed in the
tree's colour (`.mi-glow`, `--lit`). After a moment `.mind-head`/`.mind-sky` fade in and the wash fades out;
`.mind-dock` eases up slowly to 40%, then the rest of the way. Before that, the empty sky spells the phrase
`INTRO_LINES` in constellations (`introWordsSvg`, `.mi-words` in the backdrop): letters are strokes on a 4 × 6 grid
(`STAR_FONT`, only the letters the phrase needs), each corner a star. It has no animation of its own (letters writing
themselves in was removed on purpose): it comes down with the sky and fades out at `WORDS_OUT`, just before the trees
arrive. Narrow windows wrap the lines. The intro always opens the first tree (`mind.trees[0]`), not the last one open. `.mi-band` (the gradient above the forest that blends
it into the sky) must fade out during the pan: it ends over the bottom bar, and removing it there made the bar blink.
The trees load meanwhile. `.intro` on `#mindView` keeps the hidden parts from taking the pointer; a click or key
finishes it; `closeMindSpace` stops it (`mindIntro.stop`). **There is no undo (⌘Z) in the Mind Space: it was removed on purpose.**
Esc while naming a shape just placed still takes it away (`finishThought`). All drags go through `mind.drag` (`pan` / `node` /
`link` / `seed`; `startMindDrag` → `moveMindDrag` → `dropMindDrag`, or `cancelMindDrag` on Esc) on window
listeners. Don't use pointer capture or redraw on select (`selectMind` only toggles classes), or double-clicks
miss their element. `drawMindLinks` draws lines under the rectangles (`#mindLinks`) and stars on top
(`#mindJoints`), using `mind.sizes` measured in `renderThoughts`. Pan and zoom (`mind.views`) aren't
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
**View-only on a phone.** `mindReadOnly()` (`PHONE` = `(hover: none) and (pointer: coarse)`) puts `.view-only` on
`#mindView` (set in `renderMind`, and again when the media query changes). CSS hides the whole dock (Fit too), the side ghosts (`.mind-ghost`), ＋ New tree,
✎, ports, ✕, `#mindLinkBar` and the tree form. In JS every edit entry point returns early (`addThought`, `nameThought`,
`removeMindSel`, `turnLink`, `openMindForm`, the dblclick and the keys except ← →). Every sky press is a
`pan`, a tap (no move) toggles `mind.hover` to show that shape's directions (there's no hover on touch), and a tap on a
tree name just travels (no hold-to-reorder). The names are smaller there (`.view-only` rules in `style.css`) and a finger
slides `#mindTrack` (`startNameSwipe` / `moveNameSwipe` / `endNameSwipe`, `mindSwipe`, touch only) without changing the open
tree; `mindSwipe.ate` swallows the click a slide ends with, and tapping the open name re-centres it (`centerMindName`). Pinch works on any touch screen: `mindTouches`, `startPinch`, `movePinch`
and `liftTouch` keep the sky point between the fingers under them, and `.mind-sky` has `touch-action: none`. `zoomRange()`
lets a phone zoom out to 0.08 (the Mac keeps `MIND_ZOOM`). Never let the phone save a tree.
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
  up without a restart. It is created empty (`{ "templates": [] }`, no example routines, on purpose)
  on first start. `data/` is git-ignored: a fresh clone starts with no data at all. Templates are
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
- The UI copy uses forest wording: trackers are "planted", the progress bar is a "potion",
  and "tended" means updated. Keep new copy in that voice.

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
