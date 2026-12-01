# Grove 🌲

A forest-themed progress tracker that runs on your own laptop.

```bash
npm start          # or: node server.js
```

Then open **http://localhost:4321**. No install step, as there are no dependencies (needs Node 18+).

## Where your data lives

Everything is saved in `data/projects.json` (created the first time you plant a tracker).
It's plain JSON, so you can back it up, sync it with Dropbox/iCloud, or edit it by hand while the server is stopped.
Your notebook pages live separately in `data/journal.json` (same rules: edit it by hand only while the server is stopped).

## Using it

- Click **＋ Plant** in the top bar (or start from the welcome screen), pick **Journey** or
  **Routine**, type a name and plant it. Both open an editor (see below). **← Back** or Esc
  returns to the tracker you were on. (A simple goal is just a journey with one stage at 100%.)
- Fill a journey's selected stage by **dragging** its bar or with the **← →** keys (Shift for 5).
- Older plain projects (from before journeys took over) are turned into a one-stage journey the
  next time the server starts, keeping their history. The untouched file is kept as
  `data/projects.json.before-journeys.bak`.
- Scroll down for the **Trail log**: every change, newest first.
- The forest has weather: every 10 minutes there's a 20% chance of a 10-minute shower (never two
  in a row), day or night. The sky greys a little while it rains. It's just for looks.
- Click the pencil (or double-click the title) to rename; use the bin icon to delete.
- Click **Notebook** in the top bar to journal. It opens a notebook over the forest: your pages
  are in the binder on the left (most recently written first), and the open page is on the right.
  Use **＋** to name a new page, click the title to rename it, and use the bin to tear a page out.
  Writing saves itself a moment after you stop typing (Cmd/Ctrl+S saves right away). Esc or ✕ closes
  it, and it reopens on the page you were last on.
  To **highlight**, select some words and click the marker button or press Option+H. Do the same on
  highlighted words to clear them, or put the caret on a highlight to clear all of it.
- The forest has its own **day and night**: one full day lasts 20 minutes. The sun rises on the left,
  crosses the sky and sets on the right, then the moon follows with the stars and fireflies. It
  runs off the clock, so a reload shows the same time of day.

## Today (one place to decide what to do next)

Grove opens on **Today** (or open `#today`, or click the first wooden sign, **Today**). It gathers
everything open into four lanes, so you don't have to visit each tab to decide what's next:

- **Routines**: each routine with today's day. **Start** it, or tick its open tasks right there.
- **Journeys**: one row per journey, with how full it is and the stage it's on. Click it to open the
  journey and do the work there.
- **Todos**: your open todos, with a box at the bottom to add one quickly (worth 5%).
- **Clearing**: your areas, thirstiest first, each with a **💧 Tend** button (a tend with no note).

Click a thing's name to open it in its own view. Click **☆** to pin it into **today's plan**, the paper
strip at the top. The plan is kept per day, in pin order, and the number on the Today sign is how
many planned things are still open. Done things stay in the strip, faded. Click ★ to unpin one. Pins
for things that are gone (a removed todo, an uprooted area) just stop showing.

**The day planner** is the column of half hours on the right, like a one-day calendar. Drag any row
(from the plan strip or a lane) onto a half-hour slot to put it there, and drag it again to schedule it
at more times (Thesis at 3 PM and 3:30 PM for a full hour). Every block takes 30 minutes; things that
share a slot sit side by side. Drag a block to another slot to move just that block, hover it and click
**✕** to take just that block off the timeline, or drop it back on the plan strip. Putting something on
the timeline also pins it, and unpinning takes all its blocks off. Rows on the timeline show their first
time as a 🕯 tag, with `+1` and so on for the others. A red line marks now. Days planned before the
switch to half hours keep their blocks at the top of each hour.

Not today? Hover a row and click **✕** to clear it off the board. It's only gone for today: tomorrow
the board starts full again. If you clear something by mistake, **↺ Bring back** at the bottom of
that lane puts it back. Clearing a thing doesn't unpin it. Plans, cleared things and the timeline are
saved as `plans`, `hidden` and `slots` in `data/projects.json`, one entry per day.

## Todos (one list that's always there)

The wooden **Todos** sign at the left of the tabs opens your todo list (or open `#todos`). It's for
things that don't belong to any journey or routine. It has no potion, and it can't be archived or
deleted. The number on the sign is how many things are left to do.

- Type a todo, pick how much of the Grove bar it's worth (**5%**, 10%, 15% or 20%; 5% is the
  default and it resets after each add), then press Enter or **Add**.
- Click a todo to tick it off. It moves down to the **Archive** at the bottom (newest first) and
  adds its worth to the Grove. Click it in the Archive to put it back on the list, which takes the
  worth away again.
- Hover a todo and click **✎** (or click its 🌳 worth tag) to edit it, open or ticked: change the
  name and pick a new worth (5–20%). Enter or clicking away saves, Esc cancels. Changing a ticked
  todo's worth moves the Grove bar too.
- Hold an open todo for a moment, then drag it up or down the list and let go (Esc puts it back).
  The order is saved, and Today's Todos lane follows it. The Archive stays newest first.
- Hover an open todo and click **×** to remove it. Ticked todos can't be removed: untick one first.
- Ticked todos show in the Grove's Trail log. Esc or the sign again takes you back to the tracker you
  were on.
- Todos are saved as `todos` in `data/projects.json`.

## The Clearing (the rest of your life, without a calendar)

The third wooden sign, **Clearing**, opens a round clearing (or open `#clearing`). Your hero stands
in the middle and the parts of your life stand in a ring around you: health, your girlfriend,
friends, community, hobbies, the job hunt, or anything you plant. Nothing in it is scheduled. Each
area has a loose rhythm instead: "about every 2 days", "about every week".

- **Plant an area** from the idea chips (Health, Girlfriend, Friends, Community, Hobbies, Job hunt,
  each with a suggested rhythm) or with the form underneath: an optional emoji, a name and
  "about every N days" (1–60).
- **Thirst.** An area gets one level thirstier each time its rhythm passes. Below level 1 it's fresh
  and in flower. From level 1 it's thirsty: it starts to droop, dry out and lean towards you. From
  level 2 up it's parched, and it keeps getting thirstier the longer it's left. It never dies, and
  there are no streaks to break. The lines from you to each plant fade and break up the same way.
- **A tend takes two levels off** (never below 0), so it doesn't always make an area fully fresh. At
  3.5, one tend brings it down to 1.5 (thirsty). At 4.5 it's still parched after one tend and fresh
  after two. The card shows how many tends it needs to freshen up. Tends from before this change
  still count as making the area fully fresh.
- The **three thirstiest** areas get a soft blue glow and a 💧, and the line under the title names
  them: *Could use you soon: Hobbies (9 days), Friends (16 days)…* It's a suggestion for today, not
  an order. The 💧 number on the sign counts the areas that are past their rhythm.
- **Tend** an area by clicking its plant: write what you did if you like ("dinner out"), then press
  Enter or **Tend 🌿**. The card shows the last three tends, and **↶** takes one back if you clicked
  by mistake. **✎** edits the name, emoji, rhythm and worth, or **Uproots** the area.
- **Grove worth.** Every tend adds the area's worth to the Grove bar (5% by default; 5, 10, 15 or
  20%). A tend keeps the worth it had when you made it, so changing an area's worth only counts from
  then on. Uprooting an area takes its tends out of the Grove.
- Tends show in the **Clearing log** under the clearing and in the Grove's Trail log.
- Areas are saved as `areas` in `data/projects.json`:
  `{ id, name, emoji, every, worth, createdAt, tends: [{ id, at, note, worth, levels }] }`.

## Journeys (a goal split into stages)

A journey is a big goal made of named stages, e.g. a thesis with *Chapter 1 · Introduction*,
*Chapter 2 · Related work*, and so on. Each stage has its own bar and a **share** of the journey,
and the shares must add up to **exactly 100%**: the editor won't plant or save until they do
(**Split evenly** shares 100% across the stages for you).

- The big potion shows the whole journey: each stage's progress weighted by its share. It can't be
  dragged; you fill the stages.
- Click a stage to pick it, then use **← →** on that stage, or drag the stage's own bar. **↑ ↓**
  picks another stage. There's no undo button; the undo API still exists.
- Hover a stage and use its **↑ / ↓** arrows (left of the ＋) to move it up or down the journey.
  The order is saved; progress and shares don't change, and no Trail log entry is added.
- **Hold and drag:** press and hold a stage row, task or smaller task for a moment, then drag it
  up or down its list and let go (Esc puts it back). A quick click still picks, expands or ticks as
  usual. A hand-filled stage's bar still fills when pressed, so hold its name to move it.
- The journeys in the **Journeys** menu move the same way: hold one, then drag it up or down. A quick
  click still opens it. The order is saved, and Today's Journeys lane follows it (full ones last).
- **Stage tasks:** click the grey **＋** to the right of a stage's bar to add tasks to it (type a name,
  press Enter, add as many as you like; Esc closes the box). Task and smaller-task names have no
  length limit: long ones wrap onto more lines, and the box grows as you type. Once a stage has tasks, its bar fills
  from them: each task is worth 100% ÷ the number of tasks (3 tasks → 33.3% each). The selected
  stage's tasks show under its row, one per line; click one to tick or untick it, hover it and click
  × to remove it, or use its **↑ / ↓** arrows to move it up or down the list (smaller tasks too).
  Hover a task (or smaller task) and click its **✎** to rename it: Enter or clicking away saves,
  Esc cancels. Renaming doesn't add a Trail log entry, and older entries keep the old name.
  The order is saved, so you can keep the next task at the top. A stage with tasks starts **collapsed** (`2/3 tasks ›`): clicking a stage selects it
  and opens its tasks, and clicking the selected stage again collapses or expands them.
- **Smaller tasks:** hover a task and click its **＋** to split it into smaller tasks, listed under it.
  The task's slice is shared evenly between them (a 33.3% task with 3 smaller tasks → 11.1% each),
  and the task ticks itself once they're all done, so you tick the smaller tasks rather than the task.
  A task with smaller tasks starts **collapsed** (showing e.g. `1/3 ›`); click it to show or hide them.
  This is the deepest level: smaller tasks can't be split again.
  A stage with tasks can't be dragged or filled with the buttons. Remove all its tasks to fill it by
  hand again.
- The list icon next to the title reshapes the journey: rename, add or remove stages, change shares.
  Stages you keep keep their progress and tasks; a removed stage takes them with it.

## The Grove (one bar that everything fills)

Click the **Grove** logo in the top left (or open `#grove`) to see the Grove: a master bar that every
journey and routine fills, archived ones included, plus every ticked todo and every tend in the
Clearing. The logo itself shows a slim Grove bar and your
token count.

- Each tracker has a **Grove worth**: how much of the Grove bar it fills when it's full. At 100% a full
  tracker fills the bar once; at 300% it fills it three times; at 30% it fills under a third. It
  counts as you go, so a journey worth 300% that's 10% done gives the Grove 30%.
- Every time the bar passes 100% it loops back round and you earn a **Grove token**. Going back
  down (unticking, dragging a stage back, undo) moves the Grove back too and can take tokens away.
- **Tokens have types**: **Terraform** (a shovel), **Recruit** (a tree), **Design** (a blueprint) and
  **Building** (a hammer). You choose the type of your *next* token before you earn it, and that
  choice is locked in. When the next token has no type yet, a red **!** shows on the Grove logo.
  Open the Grove and pick a card. The token is yours when the bar fills. For now only **Design**
  can be picked: the other three cards are shown greyed out with a 🔒 and say "Locked" on hover.
- Choices are kept in a log and never change. If a token withers, its type stays saved, so filling
  the bar again grows the same type back, and anything you'd already chosen for later stays too. If
  the bar fills before you've chosen, the token grows as a **?** coin until you pick its type.
- **Spending tokens at the campfire.** Below your tokens in the Grove is a big 🔥 **Spend tokens**
  button. Click it, pick a token type and how many, then confirm. **Every token is worth 1 hour**,
  whatever its type, so spending 3 Design tokens starts a 3-hour **Design** timer. The timer shows
  under the campfire with a countdown, and when it runs out the same chime as a routine's time's-up
  alarm plays (plus a macOS notification if the tab is in the background). Spent tokens leave your
  hand for good and the logo's 🪙 count drops. Spends and timers show in the Grove's Trail log.
  Only typed tokens can be spent (not **?** ones). Several timers can burn at once, and there's no
  way to put one out early, but each timer has a **⏸ Pause** button that banks the fire: the clock
  stops (and no alarm rings) until you click **▶ Resume**, then it carries on from where it was. As with routines, nothing rings if Grove isn't open in a tab when a
  timer ends. If a token you already spent withers, that type is short until the bar grows it back.
- Set the worth in the editor when you plant or edit a journey or routine (the **Grove worth** box).
  Changing a routine's worth also counts for today's day if it isn't archived. Earlier days keep theirs.
- **Archiving keeps** what a tracker gave the Grove. **Deleting takes it away**, and the delete
  prompt tells you how much.
- The Grove bar and token count are never saved anywhere. They're worked out from your trackers each
  time. A tracker without a worth counts as 100%. Only the token choices and the campfire spends are
  saved (`grove.picks` and `grove.spends` in `data/projects.json`).

## Daily routines (task templates)

Routines live in `data/templates.json` (created on first start with a "Get out of bed" example).
You can manage them in the app or by hand:

- **In the app:** choose **＋ Plant → Routine** (or **Routines → ＋ New routine**), give it a name and
  a list of tasks. Every task fills an equal share of the potion (4 tasks → 25% each), so ticking
  them all fills it to 100%. Planting a routine also starts today's copy.
  The ✎ next to a routine in the **Routines** menu edits or deletes it. Edits apply from the next
  day you start it; a day that's already started keeps its own tasks.
  To reorder routines, hold one in the menu and drag it up or down (Esc puts it back). This changes
  their order in the file. Today's Routines lane follows it, with started ones first and done ones last.
- **By hand:** edit the file and the change shows up the next time you open the **Routines** menu,
  with no restart needed. Saving from the app rewrites the file (keeping any extra fields you added),
  so don't have it open with unsaved changes at the same time.

```json
{
  "templates": [
    {
      "id": "get-out-of-bed",
      "name": "Get out of bed",
      "tasks": [
        { "name": "Fold sheet" },
        { "name": "Brush teeth" },
        { "name": "Breakfast or lunch" }
      ]
    }
  ]
}
```

- `id` must be unique and should stay the same; it's how Grove knows whether today's copy already exists.
- `worth` (optional) is the routine's Grove worth, a number from 0 to 1000 (percent). Left out, it's 100.
  The app only writes it when it isn't 100.
- `bonusBy` (optional) is an **early bonus** time of day, like `"10:00"` (24-hour, your local time).
  Set it in the editor's **Early bonus** box, or leave it empty for none. If every task of that day is
  ticked before that time, the routine gives the Grove **30% more** (a full routine worth 20% gives 26%).
  Finish later and you get the normal share. It's worked out from when the last task was ticked, so
  unticking and re-ticking after the time loses the bonus. Each day starts fresh with the routine's
  current time; changing it also counts for today's day if it isn't archived. The task panel and the
  Today board show ⏰ while there's still time, ⭐ once it's earned. The bonus shows in the Grove trail.
- Each task only needs a `name`. Tasks are equal shares of the potion. An old `"percent"` field on a
  task is ignored, and the app drops it the next time it saves that routine.
- **Routines → Start Nov 15** creates *Get out of bed Nov 15*. Only one per routine per day;
  clicking it again just opens today's.
- Click tasks to tick them (click again to untick). Each tick fills an equal share, so the potion
  is full once every task is done.
- A full potion can be **archived**. Archived trackers leave the tabs and live under **Archive**,
  where you can open or restore them.

## Files

| File | What it does |
| --- | --- |
| `server.js` | Tiny Node server. Serves the page and reads/writes `data/projects.json` and `data/journal.json` |
| `public/app.js` | Potion flask, hero animation, tabs, Trail log |
| `public/sprite.js` | The pixel-art hero. Edit the letter grids to redesign them |
| `public/style.css` | Forest theme |

Change the port with `PORT=5000 npm start`.
