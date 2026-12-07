# Grove 🌲

A forest-themed progress tracker that runs on your own laptop.

```bash
git clone -b release https://github.com/LeviBetsy/Grove.git
cd Grove
npm start          # or: node server.js
```

Then open **http://localhost:4321**. No install step, as there are no dependencies (needs Node 18+).
To get the latest version later, run `git pull` in the folder and restart Grove. Your data stays where it is.

## Editions

Grove comes in two editions, picked by the `GROVE_EDITION` setting:

- **public** (the default, what `npm start` runs): every Grove token is a 🎂 **Reward**, and there's no Rookery.
- **personal** (`npm run start:me`, or `GROVE_EDITION=personal npm start`): the maker's own Grove, with the
  Rookery and four token types to choose between.

The `release` branch is the one to clone. It's updated whenever a new version is ready.

## Where your data lives

Everything is saved in `data/projects.json` (created the first time you plant a tracker).
It's plain JSON, so you can back it up, sync it with Dropbox/iCloud, or edit it by hand while the server is stopped.
Your notebook pages live separately in `data/journal.json`, and your Mind Space in `data/mindspace.json`
(same rules: edit them by hand only while the server is stopped).

## Using it

- Choose **Journeys → ＋ New journey** or **Routines → ＋ New routine** (or start from the welcome
  screen). Both open an editor (see below). **← Back** or Esc returns to where you were. (A simple goal is just a journey with one stage at 100%.)
- Fill a journey's selected stage by **dragging** its bar or with the **← →** keys (Shift for 5).
- Older plain projects (from before journeys took over) are turned into a one-stage journey the
  next time the server starts, keeping their history. The untouched file is kept as
  `data/projects.json.before-journeys.bak`.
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

Grove opens on the **Grove** view, your master bar and tokens (also the Grove logo, or `#grove`). The
**Tree Vault** week planner is a click away in the top bar (see **Tree Vault** below). New here? Click the
**book with a ?** next to the Grove title for a short guide: it lights up the Grove bar, your tokens, the
campfire and each button in the top bar in turn and explains what they do (**← →** or Next/Back to step,
**Esc** to close). In the public edition the guide opens on its own the first time you open a new
install of Grove (it's remembered as `guideSeenAt` in `data/projects.json`). There used to be a
**Today** board as well; it has been removed. Its old plans are still in `data/projects.json` as
`plans`, `hidden` and `slots`, but nothing reads them any more.

## Todos (one list that's always there)

The wooden **Todos** sign at the left of the tabs opens your todo list (or open `#todos`). It's for
things that don't belong to any journey or routine. It has no potion, and it can't be archived or
deleted. The number on the sign is how many things are left to do.

- Type a todo, pick how much of the Grove bar it's worth (0%, **5%**, 10%, 15% or 20%; 5% is the
  default and it resets after each add; 0% means it counts for nothing in the Grove), then press Enter or **Add**.
- Click a todo to tick it off. It moves down to the **Archive** at the bottom (newest first) and
  adds its worth to the Grove. Click it in the Archive to put it back on the list, which takes the
  worth away again.
- Hover a todo and click **✎** (or click its 🌳 worth tag) to edit it, open or ticked: change the
  name and pick a new worth (0–20%). Enter or clicking away saves, Esc cancels. Changing a ticked
  todo's worth moves the Grove bar too.
- Hold an open todo for a moment, then drag it up or down the list and let go (Esc puts it back).
  The order is saved, and the Tree Vault's ledger follows it. The Archive stays newest first.
- Hover an open todo and click **×** to remove it. Ticked todos can't be removed: untick one first.
- Esc or the sign again takes you back to the tracker you
  were on.
- Todos are saved as `todos` in `data/projects.json`.

## The Clearing (removed)

There used to be a **Clearing** view for life areas you tended every few days. It has been removed.
The tends you made are still saved as `areas` in `data/projects.json`, still count in the Grove bar,
but they can't be changed and no new ones can be added.

## Quest (one or two things to fulfill in yourself)

**Quest** in the top bar (or `#quest`) lists your quests: the things you want to change about yourself
and fulfill. You're on just one or two at a time.

- **Add a quest**: a name (up to 60 characters) and, if you like, a longer description (up to 1,000
  characters, line breaks kept). Enter in the name box or Cmd/Ctrl+Enter in either box adds it.
- **Hover** a quest's name to read its description.
- **Pick** one or two. They move to the cards at the top and to the top of the Tree Vault, and
  stay picked day after day until you click **Put down**. To pick a third, put one down first.
- **Days picked.** Every quest shows how many days it's been picked. The day you pick it is day 1, and
  the day you put it down counts too. If you pick it again later, the count carries on from where it
  was. Picking a quest and putting it down on the same day adds nothing, in case it was a misclick.
- Hover a quest and click **✎** to edit its name and description (its days stay), or **×** to remove
  it along with its days. Esc closes the edit form. Esc or the button again leaves Quest.
- Quests don't add anything to the Grove bar.
- They're saved as `quests` in `data/projects.json`:
  `{ id, name, desc, createdAt, stints: [{ from, to }] }`. Each stint is a stretch of local days
  (`YYYY-MM-DD`), and `to` is `null` while the quest is picked.

## The Rookery (job applications, personal edition only)

The Rookery only exists in the personal edition (see **Editions**). **Rookery** in the top bar (or `#rookery`) is a raven's roost for the job hunt. Every application you send
is a sealed letter a raven carries to a keep (the company) for a post (the position).

- **Send a raven**: the company and the position (both needed, up to 60 characters each) and, if you like,
  a note (up to 280 characters). The date is logged for you when you send it.
- Every letter adds **5%** to the Grove bar. The header shows how many you've sent and how much they've
  gathered so far. The count also shows on the top-bar button.
- Letters are listed newest first. Hover one and click **×** to take it back (a mistake); its 5% leaves
  the Grove.
- Saved as `letters` in `data/projects.json`: `{ id, company, position, note, worth, sentAt }`. Each letter
  keeps the worth it was sent with, so changing the rate later won't change old letters.

## Mind Space (a night sky for your thoughts)

**Mind Space** in the top bar (or `#mind`) is for organizing your thoughts. It's separate from
everything else: nothing in it shows up in the Tree Vault, and it doesn't add to the Grove. Each **tree** is a
constellation with its own name and colour, made of named shapes joined by glowing links.

The first time you open it in a browser tab, a telescope is set down on a hill in the night forest and
the view tilts up to an empty sky glowing in your first tree's colour (the intro always opens your first tree). Stars spell out *"You are the thoughts
and emotions that you choose not the ones that lead you"* as constellations, then the phrase fades and the trees and the bottom bar
fade in. It plays once per tab (a reload doesn't replay it; a new tab does). Click or press
any key to skip it. It doesn't play if your system asks for reduced motion.

There are eight shapes, and hovering over one (in the bottom bar or in the sky) shows what it stands for:
**rectangle = Trigger**, **triangle = Emotion**, **oval = Thought**, **octagon = Counterthought**,
**hexagon = Action**, **parallelogram = Counteraction**, **diamond = Need** and **pentagon = Consequence**. Shapes grow to fit their names. Rectangles from before there were other shapes count as Triggers.
The outlines of Counterthoughts and Counteractions are always brighter than the others', and so is every link attached to them.

- **Trees.** **＋ New tree** asks for a name and a colour: pick a swatch, or the rainbow one for any
  colour. The sky takes on the open tree's colour. Its name sits at the top. Click the name (or its ✎) to rename, recolour or remove the tree. Removing a
  tree can't be undone.
- **Travel.** Scroll over the names at the top to move between trees, one per swipe. You can also
  click a name or use **← →**. The trees on either side show small and far off at the edges. Grove
  reopens on the tree you were last on. To reorder the trees, press and hold a name, then drag it left
  or right (Esc puts it back).
- **Add a shape** by dragging it from the bottom bar into the sky, or click it there to place one near
  the middle. Double-clicking open sky adds the shape you used last, which is lit in the bottom bar (the
  rectangle after a refresh). Type its name (up to 200 characters). Enter or clicking away saves; Esc
  takes the new shape away. Double-click a shape to rename it, or select it and press Enter. A shape's
  type can't be changed after it's placed.
- **Move a shape** by dragging it. Its links follow. Esc mid-drag puts it back.
- **Link shapes:** hover one and drag one of the stars on its edges onto another. Letting go anywhere
  else adds nothing.
- **Directions:** every link has one, at first towards the shape you dragged the link to. Click a link,
  then click the arrow button over its middle (or press A) to turn it around; the arrow points the way
  the click will set. Hover a shape to see its directions: every link coming into or going out of it
  gets a lit chevron arrow in its middle, pointing the way it goes.
- **Remove:** hover a shape and click **✕**, or select it and press Delete. Its links go too. To cut a
  link, click it, then click its **✕** or press Delete. There is no undo, so removing is for good.
- **Look around:** drag open sky or scroll with two fingers to pan. Pinch, or hold ⌘ or Ctrl while
  scrolling, to zoom. **Fit** brings the whole tree into view.
- **On a phone** (any touch screen without a mouse), the Mind Space is **view-only**. The tree names
  at the top are smaller. Swipe them left or right to look through your trees, then tap one to open it
  (tapping the open one slides the names back to it). Drag the sky with one finger to pan, pinch to zoom, and tap a shape to show (or hide)
  its directions. The whole bottom bar (Fit included), ＋ New tree, ✎, stars, ✕ and the link buttons are
  hidden, and so are the far-off trees at the sides, so only the open tree shows. Double-clicks and keys
  change nothing, so nothing is saved from the phone. A tree opens
  fitted to the screen (a phone can zoom out further than the Mac to make it fit).
- Everything saves as you go. If Grove can't be reached, it keeps trying while the page is open. If a
  tree was changed in another window, Grove loads the newer version and asks you to make your change again.
- Trees are saved in `data/mindspace.json`, up to 60 trees of 300 shapes each:
  `{ id, rev, name, color, createdAt, updatedAt, nodes: [{ id, kind, name, x, y, count? }], links: [{ a, b, to }] }`.
  A link's `to` (one of its own ends) is the shape its direction points at. Older links saved without
  one point at `b`, and get it written in when their tree is next saved.
  `count` is left over from a removed counter: the app ignores it but keeps saved values. `kind` is `trigger`, `emotion`, `thought`, `counterthought`, `action`, `counteraction`, `need` or `consequence` (missing = `trigger`). `x, y` is the middle of the
  shape's box, in pixels from the middle of the sky.

## Tree Vault (your week's non-negotiables)

Open the **Tree Vault** from the top bar (or `#vault`). It's the inside of an
old tree where an owl keeps the ledger of your time. For now it's a week planner for the things you won't
move, Sunday to Saturday. Views you open from it (Grove, Todos, Quest, Mind Space, New journey) come back to it
on Esc.

The first time it opens in a browser tab you arrive at it through the forest: a huge tree whose top is lost
above, with a round door at its foot signed *Tree Vault*. Three knocks, the door swings in on the dark, and you
go through into the vault. Like the Mind Space's intro it plays once per tab, a click or any key skips it, and it
doesn't play if your system asks for reduced motion.

The vault:

- **The ledger** on the left lists your meals (Lunch and Dinner, in blue), routines, journeys and open todos. Drag a name onto a day to
  block out an hour from the quarter hour you drop it on.
- **Events** sit at the top of the ledger: drag **New event** onto a day for a one-off (a dentist visit, a
  call) and type its name where it lands. Enter or clicking away keeps it, Esc lets it go. Double-click an
  event to rename it. Events are only on the week; they don't add to the Grove.
- **Stretch** a block by dragging its bottom edge (15-minute steps, at least 15 minutes). **Move** it by
  dragging it to another time or day; it keeps its length. Take it off with its ✕, or by dropping it back
  on the ledger. Blocks that overlap sit side by side.
- **Your picked quests** sit in the middle of the header, so they're in sight while you plan. Hover one to
  read its description, or click it to open Quest.
- Each real week is planned separately. Use **‹ ›** to move between weeks and **This week** to come back.
- **See one day on its own** by clicking its date. The day fills the whole board; click the date again (or press
  Esc) to zoom back out to the week. While you're on one day, **‹ ›** move a day at a time and **Today** jumps to today.
- **The night is off-limits, every day:** 11 PM to 7 AM is shaded dark. Nothing can be
  dropped there or stretched into it. A block dropped on the night lands at the nearest edge (7 AM, or
  ending at 11 PM), and a stretch stops at 11 PM.
- **Every block stays editable.** You can move, stretch or take off any block, even one whose time has passed,
  and book things in the past.
- **It's only a plan.** There's nothing to report and nothing rings: no Start or Done, no time's-up chime. Come
  back when you want to.
- **When something ran over**, pull the small **red handle** at the bottom right of its block down to where it
  really ended. A red stretch hangs under it (the block's time line says "+45 min"), and pulling the handle back up
  takes it away. Nothing else moves on its own: if the red runs into the next block, the two sit side by side so you
  can see the clash, and you drag the later blocks down yourself. (The plain edge of a block still changes its plan.)
- **Rest.** The free time between a day's blocks (red stretches included) shows as see-through **rest**.
- **The Neglected bin** sits at the bottom of the ledger. Drop a block on it when you had to let it go today: it
  leaves the board but keeps its day and time, so tomorrow you can look back at what got dropped. The bin shows today
  and yesterday (a day on its own shows that day and the one before; another week shows its whole week). Drag a row
  back onto a day to plan it again, or throw it out with its ✕.
- Saved in `data/projects.json` as `vault: { "<Sunday>": [{ id, key, day, start, end, over?, binned? }] }`, where `day` is
  0 (Sunday) to 6 and `start`/`end` are hours on the quarter hour (9.25 = 9:15, 9.5 = 9:30) between 7 and 23, up to 200
  blocks a week. `over` is the red stretch in hours (ending by 11 PM) and `binned: true` puts a block in the bin.
  Older files may still hold `vaultDid` from when blocks were reported on; nothing reads it now.

## Journeys (a goal split into stages)

A journey is a big goal made of named stages, e.g. a thesis with *Chapter 1 · Introduction*,
*Chapter 2 · Related work*, and so on. Each stage has its own bar and a **share** of the journey.
You don't type the shares: in the editor you give each stage a **size**, S, M, L or XL (worth 1, 2, 3
or 5, like stage tasks; new stages start at M), and its share is its size ÷ all the sizes, so they
always add up to exactly 100% (all M → equal shares). Each row shows its share as you pick, and the
bar under the stages shows the whole split. Journeys planted before sizes keep their typed shares
until you save them in the editor, which opens them at the nearest sizes and says so.

- The big potion shows the whole journey: each stage's progress weighted by its share. It can't be
  dragged; you fill the stages.
- Click a stage to pick it, then use **← →** on that stage, or drag the stage's own bar. **↑ ↓**
  picks another stage. There's no undo button; the undo API still exists.
- **Hold and drag:** press and hold a stage row (the only way to move a stage; the order is saved,
  progress and shares don't change), task or smaller task for a moment, then drag it
  up or down its list and let go (Esc puts it back). A quick click still picks, expands or ticks as
  usual. A hand-filled stage's bar still fills when pressed, so hold its name to move it.
- The journeys in the **Journeys** menu move the same way: hold one, then drag it up or down. A quick
  click still opens it. The order is saved, and the Tree Vault's ledger follows it.
- **Stage tasks:** click the grey **＋** to the right of a stage's bar to add tasks to it (type a name,
  press Enter, add as many as you like; Esc closes the box). Task and smaller-task names have no
  length limit: long ones wrap onto more lines, and the box grows as you type. Once a stage has tasks, its bar fills
  from them. Each task has a **size**, S, M, L or XL (worth 1, 2, 3 or 5; hover its percentage to see
  it): its share is its size ÷ all the sizes in the stage, so you never type percentages and adding a
  task (it starts at M) rescales the others. Click a task's percentage to make it bigger, Shift-click
  to make it smaller (all M → equal shares, 3 tasks → 33.3% each). The selected
  stage's tasks show under its row, one per line; click one to tick or untick it, hover it and click
  × to remove it, or hold and drag it to move it up or down the list (smaller tasks too).
  Hover a task (or smaller task) and click its **✎** to rename it: Enter or clicking away saves,
  Esc cancels.
  The order is saved, so you can keep the next task at the top. A stage with tasks starts **collapsed** (`2/3 tasks ›`): clicking a stage selects it
  and opens its tasks, and clicking the selected stage again collapses or expands them.
- **Smaller tasks:** hover a task and click its **＋** to split it into smaller tasks, listed under it.
  The task's slice is shared evenly between them (a 33.3% task with 3 smaller tasks → 11.1% each),
  and the task ticks itself once they're all done, so you tick the smaller tasks rather than the task.
  A task with smaller tasks starts **collapsed** (showing e.g. `1/3 ›`); click it to show or hide them.
  This is the deepest level: smaller tasks can't be split again.
  A stage with tasks can't be dragged or filled with the buttons. Remove all its tasks to fill it by
  hand again.
- The list icon next to the title reshapes the journey: rename, add or remove stages, change their sizes.
  Stages you keep keep their progress and tasks; a removed stage takes them with it.

## The Grove (one bar that everything fills)

Click the **Grove** logo in the top left (or open `#grove`) to see the Grove: a master bar that every
journey and routine fills, archived ones included, plus every ticked todo and every tend
from the old Clearing. The logo itself shows a slim Grove bar and your
token count.

- Each tracker has a **Grove worth**: how much of the Grove bar it fills when it's full. At 100% a full
  tracker fills the bar once; at 300% it fills it three times; at 30% it fills under a third. It
  counts as you go, so a journey worth 300% that's 10% done gives the Grove 30%.
- Every time the bar passes 100% it loops back round and you earn a **Grove token**. Going back
  down (unticking, dragging a stage back, undo) moves the Grove back too and can take tokens away.
- **In the public edition every token is a 🎂 Reward** (a cake coin). There's nothing to choose: the Grove
  just shows how far you are from the next one. The next two points (types and choosing) are for the
  personal edition only.
- **Tokens have types** (personal edition): **Terraform** (a shovel), **Recruit** (a tree), **Design** (a blueprint) and
  **Building** (a hammer). You choose the type of your *next* token before you earn it, and that
  choice is locked in. When the next token has no type yet, a red **!** shows on the Grove logo.
  Open the Grove and pick a card. The token is yours when the bar fills. For now only **Design**
  can be picked: the other three cards are shown greyed out with a 🔒 and say "Locked" on hover.
- Choices are kept in a log and never change. If a token withers, its type stays saved, so filling
  the bar again grows the same type back, and anything you'd already chosen for later stays too. If
  the bar fills before you've chosen, the token grows as a **?** coin until you pick its type.
- **Spending tokens at the campfire.** Below your tokens in the Grove is a big 🔥 **Spend tokens**
  button. Click it, pick a token type and how many, then confirm. **Every token is worth 1 hour**,
  whatever its type, so spending 3 Reward tokens starts a 3-hour **Reward** timer (in the personal
  edition, 3 Design tokens start a 3-hour **Design** timer). The timer shows
  under the campfire with a countdown, and when it runs out the same chime as a routine's time's-up
  alarm plays (plus a macOS notification if the tab is in the background). Spent tokens leave your
  hand for good and the logo's 🪙 count drops.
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

Routines live in `data/templates.json` (created empty on first start). The `data/` folder is
git-ignored, so a fresh clone starts with no routines, trackers or Grove tokens.
You can manage them in the app or by hand:

- **In the app:** choose **Routines → ＋ New routine**, give it a name and
  a list of tasks. Every task fills an equal share of the potion (4 tasks → 25% each), so ticking
  them all fills it to 100%. Planting a routine also starts today's copy.
  The ✎ next to a routine in the **Routines** menu edits or deletes it. Edits apply from the next
  day you start it; a day that's already started keeps its own tasks.
  To reorder routines, hold one in the menu and drag it up or down (Esc puts it back). This changes
  their order in the file. The Tree Vault's ledger follows it.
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
- There is no early bonus any more. An old `"bonusBy"` field is ignored, and the app drops it the next
  time it saves that routine.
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
| `server.js` | Tiny Node server. Serves the page and reads/writes `data/projects.json`, `data/journal.json` and `data/mindspace.json` |
| `public/app.js` | Potion flask, hero animation, tabs |
| `public/sprite.js` | The pixel-art hero. Edit the letter grids to redesign them |
| `public/style.css` | Forest theme |

Change the port with `PORT=5000 npm start`, and the edition with `GROVE_EDITION=personal npm start`.
