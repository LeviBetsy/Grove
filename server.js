// Grove — a tiny local progress tracker.
// Zero dependencies: `node server.js`, then open http://localhost:4321
// All data lives in ./data/projects.json on this machine.

const http = require('http');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.env.PORT) || 4321;
const HOST = '127.0.0.1';
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = process.env.GROVE_DATA_DIR || path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'projects.json');
const TEMPLATES_FILE = path.join(DATA_DIR, 'templates.json');
const JOURNAL_FILE = path.join(DATA_DIR, 'journal.json');
const MIND_FILE = path.join(DATA_DIR, 'mindspace.json');
// Which Grove this is. 'public' (the default) is the version people clone: no Rookery, and a single
// Reward token. 'personal' (GROVE_EDITION=personal, `npm run start:me`) is the full one.
const EDITION = process.env.GROVE_EDITION === 'personal' ? 'personal' : 'public';
const PERSONAL = EDITION === 'personal';

// Written to data/templates.json the first time the server starts: no routines, so a fresh
// install starts empty. Routines can be added in the app (Plant → Routine) or by editing that
// file by hand; the server re-reads it on every request.
const DEFAULT_TEMPLATES = { templates: [] };

// ---------- storage ----------
function loadDb() {
  try {
    const db = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    if (!Array.isArray(db.projects)) throw new Error('missing "projects" array');
    return db;
  } catch (err) {
    if (err.code === 'ENOENT') return { projects: [] };
    // Never silently overwrite a file we couldn't read.
    console.error(`\n  Could not read ${DATA_FILE}: ${err.message}`);
    console.error('  Fix or move that file, then start again.\n');
    process.exit(1);
  }
}

const db = loadDb();
let writeQueue = Promise.resolve();

// Plain projects (no `tasks`, no `stages`) are gone: each old one becomes a journey with a single
// stage that holds all of its progress. Its history is rewritten as fills of that stage so the
// Trail log, chart and undo keep working.
function migratePlainProjects() {
  let changed = 0;
  for (const p of db.projects) {
    if (p.tasks || p.stages) continue;
    p.stages = [{ id: 's1', name: p.name, share: 100, progress: round1(clamp(Number(p.progress) || 0, 0, 100)) }];
    let prev = 0;
    for (const h of p.history || []) {
      if (h.kind === 'start') { prev = h.value ?? 0; continue; }
      Object.assign(h, { stage: 's1', stageName: p.name, stageFrom: prev, stageTo: h.value });
      prev = h.value;
    }
    p.progress = p.stages[0].progress;
    changed++;
  }
  return changed;
}

// Grove tokens have a type, picked before they're earned. db.grove.picks is an append-only log:
// pick i is the type of token i+1. Tokens themselves stay derived (on the client) from the trackers,
// so a token that withers keeps its pick, and refilling grows the same type again.
// The public edition has one type, reward, and no picking (every token is a reward).
const TOKEN_TYPES = PERSONAL ? ['terraform', 'recruit', 'design', 'building'] : ['reward'];
const TOKEN_NAMES = TOKEN_TYPES.map((t) => t[0].toUpperCase() + t.slice(1)).join(', ').replace(/, ([^,]*)$/, ' or $1');
// Spending tokens at the campfire (db.grove.spends, append-only): each token buys one hour on a timer.
const HOUR_MS = 60 * 60 * 1000;
const MAX_SPEND = 24;
const MAX_KEY_LEN = 200;  // a Tree Vault block's key (routine:<id>, journey:<id>, todo:<id>)
const MAX_VAULT_BLOCKS = 200; // blocks on one week of the Tree Vault
// The Tree Vault's night, every day: nothing may be booked from 11 PM to 7 AM (same in app.js)
const VAULT_WAKE = 7;
const VAULT_SLEEP = 23;
// Blocks start and end on the quarter hour (same in app.js)
const VAULT_STEP = 4;
// a Tree Vault block with this key is an event: a one-off with its own name, not a tracker or todo (same in app.js)
const VAULT_EVENT = 'event';

// A file without Grove picks gets an empty log: a fresh install has no tokens yet.
// (Files from before token types already had their first picks seeded back then.)
function migrateGrove() {
  if (db.grove && Array.isArray(db.grove.picks)) return false;
  db.grove = { ...(db.grove || {}), picks: [] };
  return true;
}

function saveDb() {
  const snapshot = JSON.stringify(db, null, 2);
  writeQueue = writeQueue.then(async () => {
    await fsp.mkdir(DATA_DIR, { recursive: true });
    const tmp = DATA_FILE + '.tmp';
    await fsp.writeFile(tmp, snapshot);
    await fsp.rename(tmp, DATA_FILE); // atomic swap, so a crash can't leave half a file
  });
  return writeQueue;
}

// ---------- journal (the notebook) ----------
// Its own file, data/journal.json: { pages: [{ id, title, body, highlights?, createdAt, updatedAt }] }.
// Same rules as projects.json: loaded once, written tmp + rename, and never overwritten if unreadable.
function loadJournal() {
  try {
    const j = JSON.parse(fs.readFileSync(JOURNAL_FILE, 'utf8'));
    if (!Array.isArray(j.pages)) throw new Error('missing "pages" array');
    return j;
  } catch (err) {
    if (err.code === 'ENOENT') return { pages: [] };
    console.error(`\n  Could not read ${JOURNAL_FILE}: ${err.message}`);
    console.error('  Fix or move that file, then start again.\n');
    process.exit(1);
  }
}

const journal = loadJournal();
let journalQueue = Promise.resolve();

function saveJournal() {
  const snapshot = JSON.stringify(journal, null, 2);
  journalQueue = journalQueue.then(async () => {
    await fsp.mkdir(DATA_DIR, { recursive: true });
    const tmp = JOURNAL_FILE + '.tmp';
    await fsp.writeFile(tmp, snapshot);
    await fsp.rename(tmp, JOURNAL_FILE);
  });
  return journalQueue;
}

const MAX_PAGE_CHARS = 200000;
const MAX_PAGES = 500;
const MAX_HIGHLIGHTS = 2000;

// Highlights are character ranges into a page's body: [{ start, end }], sorted and never overlapping.
// Returns null if the list isn't valid. Ranges past the end of the text are trimmed to fit.
function cleanHighlights(raw, length) {
  if (!Array.isArray(raw) || raw.length > MAX_HIGHLIGHTS) return null;
  if (!raw.every((h) => h && Number.isInteger(h.start) && Number.isInteger(h.end))) return null;
  const merged = [];
  const ranges = raw
    .map((h) => ({ start: clamp(h.start, 0, length), end: clamp(h.end, 0, length) }))
    .filter((h) => h.end > h.start)
    .sort((a, b) => a.start - b.start);
  for (const h of ranges) {
    const last = merged[merged.length - 1];
    if (last && h.start <= last.end) last.end = Math.max(last.end, h.end);
    else merged.push(h);
  }
  return merged;
}

// ---------- Mind Space (constellations of thoughts) ----------
// Its own file, data/mindspace.json:
// { trees: [{ id, rev, name, color, createdAt, updatedAt, nodes: [{ id, kind, name, x, y, count? }], links: [{ a, b, to? }] }] }.
// x, y is the middle of a thought, in px from the middle of the sky. count is from the old ＋ counter, which
// was removed: the app no longer shows or changes it, but saved values are kept. A link joins two thought ids;
// it has no direction unless `to` names one of its ends, which its arrows then point at (drawing only). Same rules as projects.json: loaded once, written tmp + rename, never overwritten if unreadable.
function loadMind() {
  try {
    const m = JSON.parse(fs.readFileSync(MIND_FILE, 'utf8'));
    if (!Array.isArray(m.trees)) throw new Error('missing "trees" array');
    // every link has a direction now: older ones without one point at b (where they were dragged to).
    // Only in memory; the file catches up when that tree is next saved.
    for (const t of m.trees) for (const l of t.links || []) if (l && l.to !== l.a && l.to !== l.b) l.to = l.b;
    return m;
  } catch (err) {
    if (err.code === 'ENOENT') return { trees: [] };
    console.error(`\n  Could not read ${MIND_FILE}: ${err.message}`);
    console.error('  Fix or move that file, then start again.\n');
    process.exit(1);
  }
}

const mind = loadMind();
let mindQueue = Promise.resolve();

function saveMind() {
  const snapshot = JSON.stringify(mind, null, 2);
  mindQueue = mindQueue.then(async () => {
    await fsp.mkdir(DATA_DIR, { recursive: true });
    const tmp = MIND_FILE + '.tmp';
    await fsp.writeFile(tmp, snapshot);
    await fsp.rename(tmp, MIND_FILE);
  });
  return mindQueue;
}

const MAX_TREES = 60;
const MAX_THOUGHTS = 300;        // per tree
const MAX_THOUGHT_CHARS = 200;
const MAX_LINKS = 1000;          // per tree
const MAX_MIND_COUNT = 9999;     // cap on an old saved count (the counter itself was removed)
const MIND_REACH = 20000;        // how far from the middle a thought can sit, in px
const MIND_KINDS = ['trigger', 'emotion', 'thought', 'counterthought', 'action', 'counteraction', 'need', 'consequence']; // a node's kind; older nodes have none = trigger
const MIND_COLOR_ERROR = 'Pick a colour for this tree.';
const parseMindColor = (v) => (/^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : null);

// The thoughts sent for a tree: { nodes } or { error }. A thought may have an empty name.
function cleanThoughts(raw) {
  const error = 'Those shapes couldn’t be saved. Refresh and try again.';
  if (!Array.isArray(raw)) return { error };
  if (raw.length > MAX_THOUGHTS) return { error: `A tree holds up to ${MAX_THOUGHTS} shapes. Start a new tree to keep going.` };
  const seen = new Set();
  const nodes = [];
  for (const n of raw) {
    if (!n || typeof n.id !== 'string' || !/^[\w-]{1,64}$/.test(n.id) || seen.has(n.id)) return { error };
    if (!Number.isFinite(n.x) || !Number.isFinite(n.y)) return { error };
    seen.add(n.id);
    const count = Number.isFinite(n.count) ? clamp(Math.floor(n.count), 0, MAX_MIND_COUNT) : 0;
    nodes.push({
      id: n.id,
      kind: MIND_KINDS.includes(n.kind) ? n.kind : 'trigger',
      name: cleanTaskName(n.name).slice(0, MAX_THOUGHT_CHARS),
      x: round1(clamp(n.x, -MIND_REACH, MIND_REACH)),
      y: round1(clamp(n.y, -MIND_REACH, MIND_REACH)),
      ...(count && { count }),
    });
  }
  return { nodes };
}

// The links sent for a tree, or null if the list isn't valid. Links to a missing thought, to itself or
// repeated (in either direction) are dropped. `to` is the end its arrow points at: a or b, and b when
// it's missing or neither (every link has a direction).
function cleanLinks(raw, nodes) {
  if (!Array.isArray(raw) || raw.length > MAX_LINKS) return null;
  const ids = new Set(nodes.map((n) => n.id));
  const seen = new Set();
  const links = [];
  for (const l of raw) {
    if (!l || l.a === l.b || !ids.has(l.a) || !ids.has(l.b)) continue;
    const key = [l.a, l.b].sort().join(' ');
    if (seen.has(key)) continue;
    seen.add(key);
    links.push({ a: l.a, b: l.b, to: l.to === l.a ? l.a : l.b });
  }
  return links;
}

// ---------- helpers ----------
const clamp =(v, lo, hi) => Math.min(hi, Math.max(lo, v));
const round1 = (v) => Math.round(v * 10) / 10;
const now = () => new Date().toISOString();

// Reorder `item` within `list` from a move body: {by: -1 | 1} shifts it one place (doing nothing at
// the top / bottom), {to: n} puts it at index n. Returns null for a bad body, else whether it moved.
function moveInList(list, item, body) {
  const from = list.indexOf(item);
  let to;
  if (body.to !== undefined) {
    to = Number(body.to);
    if (!Number.isInteger(to) || to < 0 || to >= list.length) return null;
  } else {
    const by = Number(body.by);
    if (by !== -1 && by !== 1) return null;
    to = clamp(from + by, 0, list.length - 1);
  }
  if (to === from) return false;
  list.splice(from, 1);
  list.splice(to, 0, item);
  return true;
}

// Like moveInList, but places count only the items `isIn` picks; the others keep their spots in `list`.
function moveAmong(list, isIn, item, body) {
  const part = list.filter(isIn);
  const moved = moveInList(part, item, body);
  if (moved) {
    let next = 0;
    list.forEach((x, i) => { if (isIn(x)) list[i] = part[next++]; });
  }
  return moved;
}
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// ---------- templates (routines) ----------
function ensureTemplatesFile() {
  if (fs.existsSync(TEMPLATES_FILE)) return;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(TEMPLATES_FILE, templatesJson(DEFAULT_TEMPLATES));
}

async function loadTemplates() {
  let parsed;
  try {
    parsed = JSON.parse(await fsp.readFile(TEMPLATES_FILE, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw new Error(`templates.json is not valid JSON: ${err.message}`);
  }
  const list = Array.isArray(parsed) ? parsed : parsed.templates;
  if (!Array.isArray(list)) throw new Error('templates.json needs a "templates" array');
  return list.map((t, i) => {
    const name = cleanName(t && t.name);
    if (!name) throw new Error(`templates.json: template #${i + 1} needs a "name"`);
    if (!Array.isArray(t.tasks) || !t.tasks.length) throw new Error(`templates.json: "${name}" needs a "tasks" list`);
    // Every task is an equal share of the potion. An old "percent" field is ignored.
    const tasks = t.tasks.map((k, j) => {
      const taskName = cleanName(k && k.name);
      if (!taskName) throw new Error(`templates.json: "${name}" task #${j + 1} needs a "name"`);
      return { name: taskName };
    });
    const worth = parseWorth(t.worth);
    if (worth.error) throw new Error(`templates.json: "${name}" has a "worth" that isn't a number from 0 to ${MAX_WORTH}`);
    return { id: String(t.id || slug(name)), name, worth: worth.worth, tasks }; // old "minutes" and "bonusBy" fields are ignored
  });
}

// How much of the Grove bar a tracker fills when it's full, in percent (300 = three Grove tokens).
// Missing, null or "" means the default 100.
const MAX_WORTH = 1000;
const WORTH_ERROR = `Grove worth should be a number from 0 to ${MAX_WORTH}%.`;
function parseWorth(v) {
  if (v === undefined || v === null || v === '') return { worth: 100 };
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > MAX_WORTH) return { error: true };
  return { worth: round1(n) };
}

// Todos: one always-there list (db.todos, absent on older files) for things outside any tracker.
// A ticked todo adds its worth (0–20% of the Grove bar, default 5) to the Grove.
const TODO_WORTH_MIN = 0, TODO_WORTH_MAX = 20, TODO_WORTH_DEFAULT = 5;
const MAX_TODO_CHARS = 200;
function parseTodoWorth(v) {
  if (v === undefined || v === null || v === '') return { worth: TODO_WORTH_DEFAULT };
  const n = Number(v);
  if (!Number.isFinite(n) || n < TODO_WORTH_MIN || n > TODO_WORTH_MAX) return { error: true };
  return { worth: round1(n) };
}

// Quests (things I want to fulfill in myself): db.quests, absent on older files. At most MAX_PICKED are
// picked at a time, and a pick lasts until it's put down. Each quest keeps its picked stretches as
// local days, `stints: [{ from, to }]`, `to` being null while it's picked. Both ends count, so the
// number of days picked is derived on the client. They add nothing to the Grove.
const MAX_PICKED = 2, MAX_QUESTS = 100, MAX_QUEST_DESC = 1000;
const isPickedQuest =(c) => c.stints.length > 0 && c.stints[c.stints.length - 1].to === null;
// The longer description keeps its line breaks (no more than one blank line in a row)
const cleanDesc = (v) => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, MAX_QUEST_DESC) : '');

// Pick a quest or put it down on a local day, so that no day is ever counted twice.
function setPicked(quest, picked, date) {
  const { stints } = quest;
  const last = stints[stints.length - 1];
  if (picked) {
    if (last && last.to >= date) last.to = null; // picked again on the day it was put down: carry on
    else stints.push({ from: date, to: null });
  } else if (last.from >= date) stints.pop();    // picked only today: a misclick, so it doesn't count
  else last.to = date;
}

// The Rookery (job applications): db.letters, absent on older files. Each letter a raven carries off is
// worth LETTER_WORTH% of the Grove. It keeps the worth it was sent with, so changing the rate later
// doesn't rewrite the past. The Grove total is derived on the client.
const LETTER_WORTH = 5, MAX_LETTERS = 2000;

// The id a raw templates.json entry is known by (same fallback as loadTemplates).
const rawTemplateId = (t) => String((t && t.id) || slug(cleanName(t && t.name)));
const MAX_TASKS = 30;

// Check a routine sent from the app's routine editor.
// Returns { name, tasks } or { error } with a message for me to read.
function routineFromBody(body) {
  const name = cleanName(body && body.name);
  if (!name) return { error: 'Give your routine a name.' };
  const list = Array.isArray(body.tasks) ? body.tasks : [];
  if (!list.length) return { error: 'Add at least one task.' };
  if (list.length > MAX_TASKS) return { error: `A routine can hold up to ${MAX_TASKS} tasks.` };
  const tasks = [];
  for (const [i, k] of list.entries()) {
    const taskName = cleanName(k && k.name);
    if (!taskName) return { error: `Task ${i + 1} needs a name.` };
    tasks.push({ name: taskName });
  }
  const worth = parseWorth(body.worth);
  if (worth.error) return { error: WORTH_ERROR };
  return { name, worth: worth.worth, tasks };
}

// The routine as written to templates.json: the worth only when it isn't 100
const templateFields = (input) => ({
  name: input.name,
  ...(input.worth !== undefined && input.worth !== 100 && { worth: input.worth }),
  tasks: input.tasks,
});

const nameTaken = (list, name, exceptId) =>
  list.some((t) => rawTemplateId(t) !== exceptId && cleanName(t && t.name).toLowerCase() === name.toLowerCase());

// Pretty-print templates.json the way it's hand-written: one task per line.
const templatesJson = (doc) => JSON.stringify(doc, null, 2)
  .replace(/\{\n\s+"name": ("(?:[^"\\]|\\.)*")\n\s+\}/g, '{ "name": $1 }')
  .replace(/\{\n\s+"name": ("(?:[^"\\]|\\.)*"),\n\s+"percent": ([\d.]+)\n\s+\}/g, '{ "name": $1, "percent": $2 }') + '\n';

let templatesQueue = Promise.resolve();

// Read templates.json, let `change` edit its raw list, then write it back (tmp + rename).
// Saves run one at a time. A file that can't be parsed is left alone, never overwritten.
// If `change` returns { error }, nothing is written.
function editTemplatesFile(change) {
  const run = templatesQueue.then(async () => {
    let doc;
    try {
      doc = JSON.parse(await fsp.readFile(TEMPLATES_FILE, 'utf8'));
    } catch (err) {
      if (err.code !== 'ENOENT') throw new Error(`templates.json is not valid JSON, so it was left alone: ${err.message}`);
      doc = { templates: [] };
    }
    const list = Array.isArray(doc) ? doc : doc && doc.templates;
    if (!Array.isArray(list)) throw new Error('templates.json needs a "templates" array');
    const result = change(list);
    if (result && result.error) return result;
    await fsp.mkdir(DATA_DIR, { recursive: true });
    const tmp = TEMPLATES_FILE + '.tmp';
    await fsp.writeFile(tmp, templatesJson(doc));
    await fsp.rename(tmp, TEMPLATES_FILE);
    return result;
  });
  templatesQueue = run.catch(() => {});
  return run;
}

// ---------- journeys (a goal split into named stages) ----------
const MAX_STAGES = 40;

// Overall progress of a journey: each stage's progress weighted by its share.
function journeyProgress(p) {
  return round1(Math.min(100, p.stages.reduce((s, st) => s + (st.share * st.progress) / 100, 0)));
}

// ---------- task shapes (JSDoc only: these are plain JSON objects, not classes) ----------
// Stage tasks and smaller tasks (subtasks) belong to journeys. A routine day has its own,
// different kind of task (RoutineTask), which has no subtasks.

/**
 * A smaller task under a stage task. One level only: a subtask never has subtasks of its own.
 * @typedef {object} Subtask
 * @property {string} id        "u1", "u2", … unique within its task (`nextId(list, 'u')`)
 * @property {string} name      cleaned by `cleanName` (trimmed, ≤ 60 chars)
 * @property {boolean} done
 * @property {string|null} [doneAt]  ISO time it was ticked; null once unticked, absent until first ticked
 */

/**
 * A task on a journey stage. Each task is a slice of its stage's bar sized by its `size` (`stageFromTasks`).
 * With subtasks, its slice is split evenly between them (`taskFraction`) and `done`/`doneAt`
 * are derived (ticked once all subtasks are done), so it can't be ticked directly.
 * @typedef {object} StageTask
 * @property {string} id        "t1", "t2", … unique within its stage (`nextId(list, 't')`)
 * @property {string} name      cleaned by `cleanName` (trimmed, ≤ 60 chars)
 * @property {boolean} done
 * @property {string|null} [doneAt]  ISO time it was ticked; null once unticked, absent until first ticked
 * @property {Subtask[]} [subtasks]  absent when it has none (never left as an empty list)
 * @property {'s'|'l'|'xl'} [size]  weight 1 / 3 / 5 (`SIZES`); absent = m (2)
 */

/**
 * A stage of a journey. While it has tasks its progress is derived from them.
 * @typedef {object} Stage
 * @property {string} id        "s1", "s2", …
 * @property {string} name
 * @property {'s'|'l'|'xl'} [size]  weight 1 / 3 / 5 (`SIZES`); absent = m (2). Sets `share` when the stages are saved
 * @property {number} share     % of the journey this stage is worth, from the sizes (`sharesOf`); all shares add up to 100.
 *                              Journeys saved before sizes keep their typed shares until they're reshaped.
 * @property {number} progress  0–100, one decimal
 * @property {StageTask[]} [tasks]  absent when it has none
 */

/**
 * A task on a routine day instance (copied from its template). Not a StageTask: it has no
 * subtasks. Each task is an equal share of the routine's flask (`taskProgress`).
 * @typedef {object} RoutineTask
 * @property {string} id
 * @property {string} name
 * @property {number} [percent]  only on older days; ignored now
 * @property {boolean} done
 * @property {string|null} [doneAt]  absent until first ticked
 */

const MAX_STAGE_TASKS = 50;
const MAX_SUBTASKS = 30;

// Next id like "t4" / "u2" for a list of { id } items
const nextId = (list, prefix) =>
  prefix + (list.reduce((m, x) => Math.max(m, Number(new RegExp(`^${prefix}(\\d+)$`).exec(x.id)?.[1]) || 0), 0) + 1);

// How much of its slice a task has earned: 0 or 1, or the share of its smaller tasks that are done.
/** @type {(t: StageTask) => number} */
const taskFraction = (t) =>
  t.subtasks && t.subtasks.length ? t.subtasks.filter((u) => u.done).length / t.subtasks.length : t.done ? 1 : 0;

// A stage task's size is a relative weight (missing = m). Its slice of the stage = its weight ÷ all weights,
// so adding, removing or resizing a task rescales the others on its own.
const SIZES = { s: 1, m: 2, l: 3, xl: 5 };
/** @type {(t: StageTask) => keyof typeof SIZES} */
const sizeOf = (t) => (t && Object.hasOwn(SIZES, t.size) ? t.size : 'm');

// A stage with tasks fills from them: each task is a slice of the stage's bar sized by its weight, and a
// task with smaller tasks splits its slice evenly between them (and ticks itself once they're all done).
// One level deep only. A stage without tasks keeps whatever progress it was given by hand.
/** @param {Stage} stage */
function stageFromTasks(stage) {
  if (!stage.tasks || !stage.tasks.length) return;
  for (const t of stage.tasks) {
    if (!t.subtasks || !t.subtasks.length) continue;
    const all = t.subtasks.every((u) => u.done);
    if (all !== !!t.done) { t.done = all; t.doneAt = all ? now() : null; }
  }
  const total = stage.tasks.reduce((s, t) => s + SIZES[sizeOf(t)], 0);
  stage.progress = round1((stage.tasks.reduce((s, t) => s + SIZES[sizeOf(t)] * taskFraction(t), 0) / total) * 100);
}

// After a stage changed (from → stage.progress), re-derive the journey and log it.
function recordStage(project, stage, from, extra = {}) {
  const next = journeyProgress(project);
  const delta = round1(next - project.progress);
  project.progress = next;
  project.history.push({ at: now(), value: next, delta, note: '', ...extra, stage: stage.id, stageName: stage.name, stageFrom: from, stageTo: stage.progress });
}

// Shares from sizes: each stage gets its weight ÷ all weights of 100%, to one decimal. Each is rounded down to
// a tenth, then the tenths left over go to the stages that lost the most (earliest first on a tie), so they
// always add up to exactly 100. Same as `sharesOf` in app.js.
function sharesOf(sizes) {
  const total = sizes.reduce((s, k) => s + SIZES[k], 0);
  const exact = sizes.map((k) => (SIZES[k] * 1000) / total); // in tenths of a percent
  const tenths = exact.map(Math.floor);
  let left = 1000 - tenths.reduce((s, v) => s + v, 0);
  [...exact.keys()].sort((a, b) => exact[b] - tenths[b] - (exact[a] - tenths[a]) || a - b)
    .forEach((i) => { if (left > 0) { tenths[i]++; left--; } });
  return tenths.map((v) => v / 10);
}

// Check stages sent from the journey editor. Stages whose `id` matches an existing one keep
// their progress; new ones start at 0. Each stage has a size (S / M / L / XL, missing = M, like
// stage tasks) and its share is worked out from the sizes, so they always add up to 100%.
// Returns { stages } or { error } with a message for me to read.
function stagesFromBody(list, existing = []) {
  if (!Array.isArray(list) || !list.length) return { error: 'Add at least one stage.' };
  if (list.length > MAX_STAGES) return { error: `A journey can hold up to ${MAX_STAGES} stages.` };
  let nextNum = existing.reduce((m, s) => Math.max(m, Number(/^s(\d+)$/.exec(s.id)?.[1]) || 0), 0) + 1;
  const used = new Set();
  const stages = [];
  for (const [i, k] of list.entries()) {
    const name = cleanName(k && k.name);
    if (!name) return { error: `Stage ${i + 1} needs a name.` };
    if (k.size !== undefined && !Object.hasOwn(SIZES, k.size)) return { error: `“${name}” needs a size: S, M, L or XL.` };
    const size = sizeOf(k);
    const old = k.id && !used.has(k.id) ? existing.find((s) => s.id === k.id) : null;
    if (old) used.add(old.id);
    stages.push({
      id: old ? old.id : `s${nextNum++}`, name, ...(size !== 'm' && { size }), share: 0, progress: old ? old.progress : 0,
      ...(old && old.tasks && { tasks: old.tasks }), // a kept stage keeps its tasks
    });
  }
  sharesOf(stages.map(sizeOf)).forEach((share, i) => { stages[i].share = share; });
  return { stages };
}

// Progress of a routine day: every task is an equal share, so done / count × 100.
// (`completed` is only set on older days, from the removed "All tasks done" button.)
function taskProgress(p) {
  if (p.completed) return 100;
  if (!p.tasks.length) return 0;
  return round1((p.tasks.filter((t) => t.done).length / p.tasks.length) * 100);
}

function recordTaskProgress(p, note, kind) {
  const next = taskProgress(p);
  const delta = round1(next - p.progress);
  p.progress = next;
  p.history.push({ at: now(), value: next, delta, note, kind });
}

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1e6) { reject(new Error('Body too large')); req.destroy(); }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch { reject(new Error('Invalid JSON')); }
    });
    req.on('error', reject);
  });
}

// Stage tasks and smaller tasks have no length cap: they wrap onto more lines in the UI.
function cleanTaskName(name) {
  return typeof name === 'string' ? name.trim().replace(/\s+/g, ' ') : '';
}

function cleanName(name) {
  return typeof name === 'string' ? name.trim().replace(/\s+/g, ' ').slice(0, 60) : '';
}

function cleanNote(note) {
  return typeof note === 'string' ? note.trim().slice(0, 280) : '';
}

// ---------- API ----------
async function handleApi(req, res, url) {
  const parts = url.pathname.split('/').filter(Boolean); // ['api','projects',id?,...]
  const method = req.method;

  // GET /api/edition — which Grove this is ('public' or 'personal'), so the page can match it,
  // and whether this install has shown its guide yet (the public edition opens it once, on its own)
  if (parts[1] === 'edition' && parts.length === 2 && method === 'GET') {
    return send(res, 200, { edition: EDITION, guideSeen: !!db.guideSeenAt });
  }

  // POST /api/guide/seen — the guide has been opened in this install (kept in projects.json, so a fresh
  // clone shows it again whatever the browser remembers)
  if (parts[1] === 'guide' && parts[2] === 'seen' && parts.length === 3 && method === 'POST') {
    if (!db.guideSeenAt) { db.guideSeenAt = new Date().toISOString(); await saveDb(); }
    return send(res, 200, { guideSeen: true });
  }

  // /api/templates — routines, stored in data/templates.json
  if (parts[1] === 'templates') {
    let templates;
    try { templates = await loadTemplates(); } catch (err) { return send(res, 500, { error: err.message }); }
    const tid = parts[2] ? decodeURIComponent(parts[2]) : null;

    if (parts.length === 2 && method === 'GET') return send(res, 200, templates);

    // POST /api/templates {name, tasks: [{name}]} — add a routine from the app
    if (parts.length === 2 && method === 'POST') {
      const input = routineFromBody(await readBody(req));
      if (input.error) return send(res, 400, input);
      const result = await editTemplatesFile((list) => {
        if (nameTaken(list, input.name)) return { error: `You already have a routine called “${input.name}”.` };
        const taken = new Set(list.map(rawTemplateId));
        const base = slug(input.name) || 'routine';
        let id = base;
        for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
        const template = { id, ...templateFields(input) };
        list.push(template);
        return template;
      });
      if (result.error) return send(res, 400, result);
      return send(res, 201, result);
    }

    // PUT / DELETE /api/templates/:id — edit or remove a routine. The id never changes,
    // and days already started keep their own copy of the tasks.
    if (parts.length === 3 && (method === 'PUT' || method === 'DELETE')) {
      const GONE = { error: 'That routine is no longer in templates.json.', status: 404 };
      if (!templates.some((t) => t.id === tid)) return send(res, 404, { error: GONE.error });
      const body = method === 'PUT' ? await readBody(req) : null;
      const input = body ? routineFromBody(body) : null;
      if (input && input.error) return send(res, 400, input);
      const result = await editTemplatesFile((list) => {
        const i = list.findIndex((t) => rawTemplateId(t) === tid);
        if (i < 0) return GONE;
        if (!input) { list.splice(i, 1); return { ok: true }; }
        if (nameTaken(list, input.name, tid)) return { error: `You already have a routine called “${input.name}”.` };
        const { name: _n, minutes: _m, worth: _w, bonusBy: _b, tasks: _t, ...extra } = list[i]; // keeps any extra hand-written fields (drops the old early bonus)
        list[i] = { id: tid, ...extra, ...templateFields(input) };
        return { id: tid, ...templateFields(input), worth: input.worth };
      });
      if (result.error) return send(res, result.status || 400, { error: result.error });
      // a new worth also counts for today's day (the app sends its local date), unless it's archived
      const day = input && typeof body.date === 'string' &&
        db.projects.find((p) => p.templateId === tid && p.date === body.date && !p.archived);
      if (day && day.worth !== input.worth) {
        day.worth = input.worth;
        await saveDb();
      }
      return send(res, 200, result);
    }

    // POST /api/templates/:id/move {to} — drop the routine at place `to` in the Routines menu (the order
    // of templates.json). Returns every routine in its new order.
    if (parts.length === 4 && parts[3] === 'move' && method === 'POST') {
      const body = await readBody(req);
      const result = await editTemplatesFile((list) => {
        const item = list.find((t) => rawTemplateId(t) === tid);
        if (!item) return { error: 'That routine is no longer in templates.json.', status: 404 };
        const moved = moveInList(list, item, body);
        if (moved === null) return { error: 'A routine moves to a place in the Routines menu.' };
        return { ok: true };
      });
      if (result.error) return send(res, result.status || 400, { error: result.error });
      return send(res, 200, await loadTemplates());
    }

    // /api/templates/:id/start {date: 'YYYY-MM-DD'} — today's instance (one per template per day)
    if (parts.length === 4 && parts[3] === 'start' && method === 'POST') {
      const template = templates.find((t) => t.id === tid);
      if (!template) return send(res, 404, { error: 'Routine not found in templates.json' });
      const body = await readBody(req);
      const date = typeof body.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.date) ? body.date : null;
      if (!date) return send(res, 400, { error: 'A date (YYYY-MM-DD) is required.' });

      const existing = db.projects.find((p) => p.templateId === template.id && p.date === date);
      if (existing) return send(res, 200, existing);

      const [, m, d] = date.split('-').map(Number);
      const t = now();
      const project = {
        id: crypto.randomUUID(),
        name: `${template.name} ${MONTHS[m - 1]} ${d}`,
        createdAt: t,
        progress: 0,
        templateId: template.id,
        date,
        tasks: template.tasks.map((k, i) => ({ id: `t${i + 1}`, name: k.name, done: false })),
        archived: false,
        worth: template.worth ?? 100,
        history: [{ at: t, value: 0, delta: 0, note: 'Routine started', kind: 'start' }],
      };
      db.projects.push(project);
      await saveDb();
      return send(res, 201, project);
    }
    return send(res, 404, { error: 'Not found' });
  }

  // /api/grove — the token pick log and the spend log
  if (parts[1] === 'grove') {
    const picks = db.grove.picks;
    const spends = db.grove.spends || [];
    if (parts.length === 2 && method === 'GET') return send(res, 200, { picks, spends });
    // POST /api/grove/spends {type, count, slot} — spend tokens at the campfire: one hour on the clock
    // per token. Append-only, like picks. Whether there are enough tokens is up to the client (the Grove
    // total is derived there); slot must equal spends.length so a double click can't spend twice.
    if (parts.length === 3 && parts[2] === 'spends' && method === 'POST') {
      const body = await readBody(req);
      if (!TOKEN_TYPES.includes(body.type)) return send(res, 400, { error: `Pick a token type to spend: ${TOKEN_NAMES}.` });
      const count = Number(body.count);
      if (!Number.isInteger(count) || count < 1 || count > MAX_SPEND) return send(res, 400, { error: `Spend a whole number of tokens, from 1 to ${MAX_SPEND}.` });
      if (body.slot !== spends.length) return send(res, 409, { error: 'Those tokens were already spent. Refresh to see your fire.' });
      const at = now();
      const endsAt = new Date(Date.parse(at) + count * HOUR_MS).toISOString();
      db.grove.spends = [...spends, { id: crypto.randomUUID(), type: body.type, count, at, endsAt }];
      await saveDb();
      return send(res, 201, { picks, spends: db.grove.spends });
    }
    // POST /api/grove/spends/:id/pause {paused} — bank (pause) or relight (resume) a burning fire.
    // While paused the spend carries pausedAt; resuming pushes endsAt later by the time it sat paused.
    if (parts.length === 5 && parts[2] === 'spends' && parts[4] === 'pause' && method === 'POST') {
      const body = await readBody(req);
      const s = spends.find((x) => x.id === parts[3]);
      if (!s) return send(res, 404, { error: 'That fire is gone. Refresh to see your campfire.' });
      if (typeof body.paused !== 'boolean') return send(res, 400, { error: 'Say whether to pause or resume the fire.' });
      const t = now();
      if (body.paused) {
        if (s.pausedAt) return send(res, 200, { picks, spends });
        if (Date.parse(s.endsAt) <= Date.parse(t)) return send(res, 400, { error: 'That fire already burned down.' });
        s.pausedAt = t;
      } else {
        if (!s.pausedAt) return send(res, 200, { picks, spends });
        const idle = Date.parse(t) - Date.parse(s.pausedAt);
        s.endsAt = new Date(Date.parse(s.endsAt) + idle).toISOString();
        s.pausedMs = (s.pausedMs || 0) + idle;
        delete s.pausedAt;
      }
      await saveDb();
      return send(res, 200, { picks, spends });
    }
    // POST /api/grove/picks {type, slot} — lock in the type of the next token. Picks are never changed.
    if (parts.length === 3 && parts[2] === 'picks' && method === 'POST') {
      if (!PERSONAL) return send(res, 400, { error: 'Every token here is a Reward, so there’s nothing to pick.' });
      const body = await readBody(req);
      if (!TOKEN_TYPES.includes(body.type)) return send(res, 400, { error: `Pick a token type: ${TOKEN_NAMES}.` });
      if (body.slot !== picks.length) return send(res, 409, { error: 'That token was already chosen. Refresh to see it.' });
      picks.push({ type: body.type, at: now() });
      await saveDb();
      return send(res, 201, { picks, spends });
    }
    return send(res, 404, { error: 'Not found' });
  }

  // /api/vault/:week — the Tree Vault: one dated week (Sunday to Saturday, keyed by its Sunday) of
  // non-negotiable blocks. db.vault is absent on older files. Each block is { id, key, day, start, end }:
  // key points at a thing (routine:<templateId>, journey:<id>, todo:<id>) or is "event" (then it also has a
  // name, up to 60 characters), day is 0 (Sunday) to 6, start/end
  // are hours on the quarter hour (VAULT_STEP) within that day, and never in the night: 7 ≤ start < end ≤ 23 (VAULT_WAKE / VAULT_SLEEP).
  // Optional: over (hours it ran over, drawn red under the block, end + over ≤ 23) and binned: true (neglected:
  // off the grid, in the bin). Any block can be added, moved, stretched or taken off at any time, past ones too.
  // There are no reports any more (removed on purpose): old db.vaultDid is left in the file, unread.
  if (parts[1] === 'vault') {
    const week = parts[2] ? decodeURIComponent(parts[2]) : '';
    const sunday = /^\d{4}-\d{2}-\d{2}$/.test(week) ? new Date(`${week}T12:00:00Z`) : null;
    if (parts.length !== 3) return send(res, 404, { error: 'Not found' });
    if (!sunday || isNaN(sunday) || sunday.toISOString().slice(0, 10) !== week || sunday.getUTCDay() !== 0) {
      return send(res, 400, { error: 'A week is named by its Sunday (YYYY-MM-DD).' });
    }
    const isMap = (x) => x && typeof x === 'object' && !Array.isArray(x);
    if (!isMap(db.vault)) db.vault = {};
    // before: the week before's neglected Saturday blocks, so a Sunday can still look back on yesterday's bin
    const prev = new Date(sunday.getTime() - 7 * 86400000).toISOString().slice(0, 10);
    const out = () => ({
      week,
      blocks: db.vault[week] || [],
      before: { week: prev, blocks: (db.vault[prev] || []).filter((b) => b.binned && b.day === 6) },
    });
    if (method === 'GET') return send(res, 200, out());
    // PUT /api/vault/:week {blocks} — replace that week's blocks
    if (method === 'PUT') {
      const body = await readBody(req);
      if (!Array.isArray(body.blocks)) return send(res, 400, { error: 'Send the week’s blocks as a list.' });
      if (body.blocks.length > MAX_VAULT_BLOCKS) return send(res, 400, { error: `A week can hold up to ${MAX_VAULT_BLOCKS} blocks. Take some off first.` });
      const onStep = (x) => typeof x === 'number' && Number.isInteger(x * VAULT_STEP);
      const ids = new Set();
      const blocks = [];
      for (const b of body.blocks) {
        if (!b || typeof b !== 'object') return send(res, 400, { error: 'Each block should be an object.' });
        if (typeof b.id !== 'string' || !b.id || b.id.length > 40 || ids.has(b.id)) return send(res, 400, { error: 'Each block needs its own id.' });
        if (typeof b.key !== 'string' || !b.key || b.key.length > MAX_KEY_LEN) return send(res, 400, { error: 'Each block needs to point at something.' });
        if (!Number.isInteger(b.day) || b.day < 0 || b.day > 6) return send(res, 400, { error: 'Each block needs a day from Sunday (0) to Saturday (6).' });
        if (!onStep(b.start) || !onStep(b.end) || b.start >= b.end) {
          return send(res, 400, { error: 'A block starts and ends on the hour or a quarter past, half past or quarter to, and ends after it starts.' });
        }
        if (b.start < VAULT_WAKE || b.end > VAULT_SLEEP) {
          return send(res, 400, { error: 'The night is off-limits: blocks have to fit between 7 AM and 11 PM.' });
        }
        const over = b.over ?? 0;
        if (!onStep(over) || over < 0 || b.end + over > VAULT_SLEEP) {
          return send(res, 400, { error: 'The red stretch runs on quarter hours and has to end by 11 PM.' });
        }
        if (b.binned !== undefined && typeof b.binned !== 'boolean') return send(res, 400, { error: 'Binned is yes or no.' });
        // an event (key "event") points at nothing: it carries its own name, given when it was dropped on a day
        const name = b.key === VAULT_EVENT ? cleanName(b.name) : '';
        if (b.key === VAULT_EVENT && !name) return send(res, 400, { error: 'Give the event a name.' });
        ids.add(b.id);
        const kept = { id: b.id, key: b.key, day: b.day, start: b.start, end: b.end };
        if (name) kept.name = name;
        if (over > 0) kept.over = over;
        if (b.binned) kept.binned = true;
        blocks.push(kept);
      }
      // Every block can be changed, whenever (the past used to be locked as planned: removed on purpose)
      if (blocks.length) db.vault[week] = blocks; else delete db.vault[week];
      await saveDb();
      return send(res, 200, out());
    }
    return send(res, 404, { error: 'Not found' });
  }

  // /api/todos — the todo list. It always exists and can't be deleted; single todos can be removed
  // only while open (a ticked one is part of the Grove). Every write returns the whole list.
  if (parts[1] === 'todos') {
    if (!Array.isArray(db.todos)) db.todos = [];
    const todos = db.todos;
    const todoId = parts[2] ? decodeURIComponent(parts[2]) : null;
    if (parts.length === 2 && method === 'GET') return send(res, 200, todos);
    // POST /api/todos {name, worth?} — add a todo
    if (parts.length === 2 && method === 'POST') {
      const body = await readBody(req);
      const name = cleanTaskName(body.name).slice(0, MAX_TODO_CHARS);
      if (!name) return send(res, 400, { error: 'Write what needs doing first.' });
      const w = parseTodoWorth(body.worth);
      if (w.error) return send(res, 400, { error: `A todo is worth ${TODO_WORTH_MIN} to ${TODO_WORTH_MAX}% of the Grove bar.` });
      todos.push({ id: crypto.randomUUID(), name, worth: w.worth, createdAt: now(), done: false, doneAt: null });
      await saveDb();
      return send(res, 201, todos);
    }
    const todo = todoId && todos.find((t) => t.id === todoId);
    if (parts.length === 3 && !todo) return send(res, 404, { error: 'That todo is gone. Refresh to see your list.' });
    // POST /api/todos/:id {done} — tick (moves it to the archive) or untick (back on the list)
    if (parts.length === 3 && method === 'POST') {
      const done = (await readBody(req)).done === true;
      if (todo.done !== done) {
        todo.done = done;
        todo.doneAt = done ? now() : null;
        await saveDb();
      }
      return send(res, 200, todos);
    }
    // PATCH /api/todos/:id {name?, worth?} — rename and/or re-worth (open or ticked; dates stay)
    if (parts.length === 3 && method === 'PATCH') {
      const body = await readBody(req);
      let name = todo.name, worth = todo.worth;
      if (body.name !== undefined) {
        name = cleanTaskName(body.name).slice(0, MAX_TODO_CHARS);
        if (!name) return send(res, 400, { error: 'A todo needs a name. Remove it instead if it’s not needed.' });
      }
      if (body.worth !== undefined) {
        const w = parseTodoWorth(body.worth);
        if (w.error) return send(res, 400, { error: `A todo is worth ${TODO_WORTH_MIN} to ${TODO_WORTH_MAX}% of the Grove bar.` });
        worth = w.worth;
      }
      if (todo.name !== name || todo.worth !== worth) {
        todo.name = name;
        todo.worth = worth;
        await saveDb();
      }
      return send(res, 200, todos);
    }
    // POST /api/todos/:id/move {to} — drop an open todo at place `to` among the open ones.
    // Ticked todos keep their places (the Archive is sorted by when they were ticked).
    if (parts.length === 4 && parts[3] === 'move' && method === 'POST') {
      if (!todo) return send(res, 404, { error: 'That todo is gone. Refresh to see your list.' });
      if (todo.done) return send(res, 400, { error: 'Finished todos stay in the order you ticked them. Untick it first to move it.' });
      const moved = moveAmong(todos, (t) => !t.done, todo, await readBody(req));
      if (moved === null) return send(res, 400, { error: 'A todo moves to a place in your list.' });
      if (moved) await saveDb();
      return send(res, 200, todos);
    }
    // DELETE /api/todos/:id — remove an open todo
    if (parts.length === 3 && method === 'DELETE') {
      if (todo.done) return send(res, 400, { error: 'Finished todos stay in the archive. Untick it first to remove it.' });
      todos.splice(todos.indexOf(todo), 1);
      await saveDb();
      return send(res, 200, todos);
    }
    return send(res, 404, { error: 'Not found' });
  }

  // GET /api/areas — the tends from the Clearing, which was removed. Read-only: they still count in the
  // Grove and show in its trail. db.areas is left as it is (absent on older files).
  if (parts[1] === 'areas') {
    if (parts.length === 2 && method === 'GET') return send(res, 200, Array.isArray(db.areas) ? db.areas : []);
    return send(res, 404, { error: 'The Clearing was removed, so life areas can no longer be changed.' });
  }

  // /api/quests — things I want to fulfill in myself, one or two picked at a time. Every write returns the whole list.
  if (parts[1] === 'quests') {
    if (!Array.isArray(db.quests)) db.quests = [];
    const quests = db.quests;
    const questId = parts[2] ? decodeURIComponent(parts[2]) : null;
    if (parts.length === 2 && method === 'GET') return send(res, 200, quests);
    // POST /api/quests {name, desc?} — add a quest (not picked yet)
    if (parts.length === 2 && method === 'POST') {
      const body = await readBody(req);
      const name = cleanName(body.name);
      if (!name) return send(res, 400, { error: 'Name your quest first.' });
      if (quests.length >= MAX_QUESTS) return send(res, 400, { error: `You can list up to ${MAX_QUESTS} quests. Remove one to make room.` });
      quests.push({ id: crypto.randomUUID(), name, desc: cleanDesc(body.desc), createdAt: now(), stints: [] });
      await saveDb();
      return send(res, 201, quests);
    }
    const quest = questId && quests.find((q) => q.id === questId);
    if (parts.length >= 3 && !quest) return send(res, 404, { error: 'That quest is gone. Refresh to see your list.' });
    if (quest && !Array.isArray(quest.stints)) quest.stints = [];
    // PATCH /api/quests/:id {name?, desc?} — edit; its days stay
    if (parts.length === 3 && method === 'PATCH') {
      const body = await readBody(req);
      const next = {};
      if (body.name !== undefined) {
        next.name = cleanName(body.name);
        if (!next.name) return send(res, 400, { error: 'A quest needs a name. Remove it instead if it’s not needed.' });
      }
      if (body.desc !== undefined) next.desc = cleanDesc(body.desc);
      Object.assign(quest, next);
      await saveDb();
      return send(res, 200, quests);
    }
    // DELETE /api/quests/:id — remove it and its days
    if (parts.length === 3 && method === 'DELETE') {
      quests.splice(quests.indexOf(quest), 1);
      await saveDb();
      return send(res, 200, quests);
    }
    // POST /api/quests/:id/pick {picked, date} — pick it, or put it down (date = the local day)
    if (parts.length === 4 && parts[3] === 'pick' && method === 'POST') {
      const body = await readBody(req);
      if (typeof body.picked !== 'boolean') return send(res, 400, { error: 'Say whether to pick this quest or put it down.' });
      if (typeof body.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(body.date)) return send(res, 400, { error: 'A day (YYYY-MM-DD) is needed to pick a quest.' });
      if (isPickedQuest(quest) !== body.picked) {
        const others = quests.filter((q) => Array.isArray(q.stints) && isPickedQuest(q)).length;
        if (body.picked && others >= MAX_PICKED) return send(res, 400, { error: `You’re already on ${MAX_PICKED} quests. Put one down first.` });
        setPicked(quest, body.picked, body.date);
        await saveDb();
      }
      return send(res, 200, quests);
    }
    return send(res, 404, { error: 'Not found' });
  }

  // /api/letters — the Rookery: job applications sent. Every write returns the whole list.
  if (parts[1] === 'letters') {
    if (!PERSONAL) return send(res, 404, { error: 'There’s no Rookery in this Grove.' });
    if (!Array.isArray(db.letters)) db.letters = [];
    const letters = db.letters;
    if (parts.length === 2 && method === 'GET') return send(res, 200, letters);
    // POST /api/letters {company, position, note?} — send a letter (logged now)
    if (parts.length === 2 && method === 'POST') {
      const body = await readBody(req);
      const company = cleanName(body.company);
      const position = cleanName(body.position);
      if (!company) return send(res, 400, { error: 'Name the keep (company) you’re writing to.' });
      if (!position) return send(res, 400, { error: 'Which post (position) is the letter for?' });
      if (letters.length >= MAX_LETTERS) return send(res, 400, { error: `The Rookery holds up to ${MAX_LETTERS} letters.` });
      letters.push({ id: crypto.randomUUID(), company, position, note: cleanNote(body.note), worth: LETTER_WORTH, sentAt: now() });
      await saveDb();
      return send(res, 201, letters);
    }
    // DELETE /api/letters/:id — take a letter back (a mistake)
    if (parts.length === 3 && method === 'DELETE') {
      const i = letters.findIndex((l) => l.id === decodeURIComponent(parts[2]));
      if (i < 0) return send(res, 404, { error: 'That letter is gone. Refresh to see your list.' });
      letters.splice(i, 1);
      await saveDb();
      return send(res, 200, letters);
    }
    return send(res, 404, { error: 'Not found' });
  }

  // /api/journal — notebook pages, stored in data/journal.json
  if (parts[1] === 'journal') {
    const pages = journal.pages;
    if (parts.length === 2 && method === 'GET') return send(res, 200, pages);
    // POST /api/journal {title} — start a new page
    if (parts.length === 2 && method === 'POST') {
      const title = cleanName((await readBody(req)).title);
      if (!title) return send(res, 400, { error: 'Give your page a name.' });
      if (pages.length >= MAX_PAGES) return send(res, 400, { error: `The notebook holds up to ${MAX_PAGES} pages. Delete a few to make room.` });
      const t = now();
      const page = { id: crypto.randomUUID(), title, body: '', createdAt: t, updatedAt: t };
      pages.push(page);
      await saveJournal();
      return send(res, 201, page);
    }
    const page = parts.length === 3 && pages.find((pg) => pg.id === parts[2]);
    if (!page) return send(res, 404, { error: 'That page is no longer in your notebook.' });
    // PATCH /api/journal/:id {title?, body?, highlights?} — rename and/or save the writing
    if (method === 'PATCH') {
      const body = await readBody(req);
      const rawMarks = body.highlights !== undefined ? body.highlights : page.highlights;
      const textLength = typeof body.body === 'string' ? body.body.length : page.body.length;
      const marks = rawMarks === undefined ? undefined : cleanHighlights(rawMarks, textLength);
      if (marks === null) return send(res, 400, { error: `Those highlights couldn't be saved. A page holds up to ${MAX_HIGHLIGHTS.toLocaleString()}.` });
      if (body.title !== undefined) {
        const title = cleanName(body.title);
        if (!title) return send(res, 400, { error: 'A page needs a name.' });
        page.title = title;
      }
      if (body.body !== undefined) {
        if (typeof body.body !== 'string') return send(res, 400, { error: 'Page text must be text.' });
        if (body.body.length > MAX_PAGE_CHARS) return send(res, 400, { error: `A page holds up to ${MAX_PAGE_CHARS.toLocaleString()} characters. Start a new page to keep writing.` });
        page.body = body.body;
      }
      if (marks !== undefined) page.highlights = marks;
      page.updatedAt = now();
      await saveJournal();
      return send(res, 200, page);
    }
    if (method === 'DELETE') {
      pages.splice(pages.indexOf(page), 1);
      await saveJournal();
      return send(res, 200, { ok: true });
    }
    return send(res, 405, { error: 'Method not allowed' });
  }

  // /api/mindspace — constellations of thoughts, stored in data/mindspace.json
  if (parts[1] === 'mindspace') {
    const { trees } = mind;
    if (parts.length === 2 && method === 'GET') return send(res, 200, trees);
    // POST /api/mindspace {name, color} — start a new tree
    if (parts.length === 2 && method === 'POST') {
      const body = await readBody(req);
      const name = cleanName(body.name);
      if (!name) return send(res, 400, { error: 'Give your tree a name first.' });
      const color = parseMindColor(body.color);
      if (!color) return send(res, 400, { error: MIND_COLOR_ERROR });
      if (trees.length >= MAX_TREES) return send(res, 400, { error: `Your Mind Space holds up to ${MAX_TREES} trees. Remove one to make room.` });
      const t = now();
      const tree = { id: crypto.randomUUID(), rev: 1, name, color, createdAt: t, updatedAt: t, nodes: [], links: [] };
      trees.push(tree);
      await saveMind();
      return send(res, 201, tree);
    }
    const tree = (parts.length === 3 || (parts.length === 4 && parts[3] === 'move')) && trees.find((x) => x.id === parts[2]);
    if (!tree) return send(res, 404, { error: 'That tree is no longer in your Mind Space.' });
    // POST /api/mindspace/:id/move {to} — put the tree at place `to` along the top. Doesn't touch its rev.
    if (parts.length === 4) {
      if (method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
      const moved = moveInList(trees, tree, await readBody(req));
      if (moved === null) return send(res, 400, { error: 'That tree couldn’t be moved there. Refresh and try again.' });
      if (moved) await saveMind();
      return send(res, 200, { order: trees.map((x) => x.id) });
    }
    // PUT /api/mindspace/:id {rev, name?, color?, nodes?, links?} — save the tree. `rev` is the one the
    // change was made on, so a stale window can't overwrite newer thoughts.
    if (method === 'PUT') {
      const body = await readBody(req);
      if (body.rev !== tree.rev) return send(res, 409, { error: 'This tree changed in another window, so here’s the latest. Make that change again.' });
      const next = { name: tree.name, color: tree.color, nodes: tree.nodes, links: tree.links };
      if (body.name !== undefined) {
        next.name = cleanName(body.name);
        if (!next.name) return send(res, 400, { error: 'A tree needs a name.' });
      }
      if (body.color !== undefined) {
        next.color = parseMindColor(body.color);
        if (!next.color) return send(res, 400, { error: MIND_COLOR_ERROR });
      }
      if (body.nodes !== undefined) {
        const cleaned = cleanThoughts(body.nodes);
        if (cleaned.error) return send(res, 400, cleaned);
        next.nodes = cleaned.nodes;
      }
      next.links = cleanLinks(body.links !== undefined ? body.links : tree.links, next.nodes);
      if (!next.links) return send(res, 400, { error: `Those links couldn’t be saved. A tree holds up to ${MAX_LINKS.toLocaleString()}.` });
      Object.assign(tree, next, { rev: tree.rev + 1, updatedAt: now() });
      await saveMind();
      return send(res, 200, tree);
    }
    if (method === 'DELETE') {
      trees.splice(trees.indexOf(tree), 1);
      await saveMind();
      return send(res, 200, { ok: true });
    }
    return send(res, 405, { error: 'Method not allowed' });
  }

  if (parts[1] !== 'projects') return send(res, 404, { error: 'Not found' });

  // /api/projects
  if (parts.length === 2) {
    if (method === 'GET') return send(res, 200, db.projects);
    if (method === 'POST') {
      const body = await readBody(req);
      const name = cleanName(body.name);
      // every planted tracker is a journey (routines come from templates)
      if (!name) return send(res, 400, { error: 'Give your journey a name.' });
      const input = stagesFromBody(body.stages);
      if (input.error) return send(res, 400, input);
      const worth = parseWorth(body.worth);
      if (worth.error) return send(res, 400, { error: WORTH_ERROR });
      const t = now();
      const project = {
        id: crypto.randomUUID(),
        name,
        createdAt: t,
        progress: 0,
        stages: input.stages,
        worth: worth.worth,
        history: [{ at: t, value: 0, delta: 0, note: 'Journey planted', kind: 'start' }],
      };
      db.projects.push(project);
      await saveDb();
      return send(res, 201, project);
    }
    return send(res, 405, { error: 'Method not allowed' });
  }

  const project = db.projects.find((p) => p.id === parts[2]);
  if (!project) return send(res, 404, { error: 'Tracker not found' });

  // /api/projects/:id
  if (parts.length === 3) {
    if (method === 'PATCH') {
      const body = await readBody(req);
      const name = cleanName(body.name);
      if (!name) return send(res, 400, { error: 'Name cannot be empty.' });
      project.name = name;
      await saveDb();
      return send(res, 200, project);
    }
    if (method === 'DELETE') {
      db.projects.splice(db.projects.indexOf(project), 1);
      await saveDb();
      return send(res, 200, { ok: true });
    }
    return send(res, 405, { error: 'Method not allowed' });
  }

  // POST /api/projects/:id/move {to} — drop the journey at place `to` in the Journeys menu (the unarchived
  // journeys). Everything else keeps its place in the file. Only the order changes (it's saved).
  if (parts[3] === 'move' && parts.length === 4 && method === 'POST') {
    if (project.archived) return send(res, 400, { error: 'Archived journeys aren’t in the Journeys menu. Restore it first.' });
    if (!project.stages) return send(res, 400, { error: 'Only journeys can be moved here. Routines move in the Routines menu.' });
    const moved = moveAmong(db.projects, (p) => p.stages && !p.archived, project, await readBody(req));
    if (moved === null) return send(res, 400, { error: 'A journey moves to a place in the Journeys menu.' });
    if (moved) await saveDb();
    return send(res, 200, { ok: true });
  }

  // /api/projects/:id/archive {archived: true|false}
  if (parts[3] === 'archive' && parts.length === 4 && method === 'POST') {
    const body = await readBody(req);
    project.archived = body.archived !== false;
    project.archivedAt = project.archived ? now() : null;
    await saveDb();
    return send(res, 200, project);
  }

  if (project.archived) return send(res, 400, { error: 'This tracker is archived. Restore it to make changes.' });

  // /api/projects/:id/tasks/:taskId {done: true|false}
  if (parts[3] === 'tasks' && parts.length === 5 && method === 'POST') {
    if (!project.tasks) return send(res, 400, { error: 'This tracker has no tasks.' });
    const task = project.tasks.find((t) => t.id === parts[4]);
    if (!task) return send(res, 404, { error: 'Task not found' });
    const body = await readBody(req);
    const done = body.done !== false;
    if (task.done === done) return send(res, 200, project);
    task.done = done;
    task.doneAt = done ? now() : null;
    if (!done && project.completed) project.completed = false; // older days: un-ticking takes the potion back off 100
    recordTaskProgress(project, done ? task.name : `Unchecked: ${task.name}`, 'task');
    await saveDb();
    return send(res, 200, project);
  }

  // PUT /api/projects/:id/stages {name?, stages: [{id?, name, size?}]} — reshape a journey (shares come from the sizes)
  if (parts[3] === 'stages' && parts.length === 4 && method === 'PUT') {
    if (!project.stages) return send(res, 400, { error: 'This tracker has no stages.' });
    const body = await readBody(req);
    const input = stagesFromBody(body.stages, project.stages);
    if (input.error) return send(res, 400, input);
    // worth is optional here: leave it as it is when it isn't sent
    if (body.worth !== undefined) {
      const worth = parseWorth(body.worth);
      if (worth.error) return send(res, 400, { error: WORTH_ERROR });
      project.worth = worth.worth;
    }
    const name = cleanName(body.name);
    if (name) project.name = name;
    if (JSON.stringify(input.stages) !== JSON.stringify(project.stages)) {
      project.stages = input.stages;
      const next = journeyProgress(project);
      const delta = round1(next - project.progress);
      project.progress = next;
      project.history.push({ at: now(), value: next, delta, note: 'Stages reshaped', kind: 'reshape' });
    }
    await saveDb();
    return send(res, 200, project);
  }

  // /api/projects/:id/stages/:stageId/... — one stage of a journey
  if (parts[3] === 'stages' && parts.length >= 6) {
    if (!project.stages) return send(res, 400, { error: 'This tracker has no stages.' });
    const stage = project.stages.find((s) => s.id === parts[4]);
    if (!stage) return send(res, 404, { error: 'That stage is no longer in this journey.' });
    const hasTasks = !!(stage.tasks && stage.tasks.length);

    // POST .../move {by} or {to} — shift the stage one place up (-1) or down (1), or drop it at place `to`.
    // Only the order changes (it's saved); overall progress is a sum, so it and the history are untouched.
    if (parts[5] === 'move' && parts.length === 6 && method === 'POST') {
      const moved = moveInList(project.stages, stage, await readBody(req));
      if (moved === null) return send(res, 400, { error: 'A stage moves one place up or down, or to a place in the list.' });
      if (moved) await saveDb();
      return send(res, 200, project);
    }

    // POST .../progress {value, note} — fill a stage by hand (only while it has no tasks)
    if (parts[5] === 'progress' && parts.length === 6 && method === 'POST') {
      if (hasTasks) return send(res, 400, { error: `“${stage.name}” fills up from its tasks. Tick them off instead.` });
      const body = await readBody(req);
      const value = Number(body.value);
      if (!Number.isFinite(value)) return send(res, 400, { error: 'Progress must be a number.' });
      const to = round1(clamp(value, 0, 100));
      const note = cleanNote(body.note);
      if (to === stage.progress && !note) return send(res, 200, project);
      const from = stage.progress;
      stage.progress = to;
      recordStage(project, stage, from, { note });
      await saveDb();
      return send(res, 200, project);
    }

    // POST .../tasks {name} — add a task; from now on the stage fills from its tasks
    if (parts[5] === 'tasks' && parts.length === 6 && method === 'POST') {
      const name = cleanTaskName((await readBody(req)).name);
      if (!name) return send(res, 400, { error: 'Give the task a name.' });
      if (hasTasks && stage.tasks.length >= MAX_STAGE_TASKS) return send(res, 400, { error: `A stage can hold up to ${MAX_STAGE_TASKS} tasks.` });
      const tasks = stage.tasks || (stage.tasks = []);
      tasks.push({ id: nextId(tasks, 't'), name, done: false });
      const from = stage.progress;
      stageFromTasks(stage);
      if (stage.progress !== from) recordStage(project, stage, from, { note: `Added task: ${name}`, kind: 'tasks' });
      await saveDb();
      return send(res, 201, project);
    }

    // POST .../tasks/:taskId/move and .../subtasks/:subId/move, {by} or {to} — shift one place up (-1)
    // or down (1), or drop at place `to` (hold-and-drag in the app).
    // Only the order changes (it's saved), so progress and history are untouched.
    if (parts[5] === 'tasks' && method === 'POST' &&
        ((parts.length === 8 && parts[7] === 'move') || (parts.length === 10 && parts[7] === 'subtasks' && parts[9] === 'move'))) {
      const task = hasTasks && stage.tasks.find((t) => t.id === parts[6]);
      if (!task) return send(res, 404, { error: 'That task is no longer in this stage.' });
      const list = parts.length === 8 ? stage.tasks : task.subtasks;
      const item = parts.length === 8 ? task : list && list.find((u) => u.id === parts[8]);
      if (!item) return send(res, 404, { error: 'That smaller task is no longer there.' });
      const moved = moveInList(list, item, await readBody(req));
      if (moved === null) return send(res, 400, { error: 'A task moves one place up or down, or to a place in the list.' });
      if (moved) await saveDb();
      return send(res, 200, project);
    }

    // PATCH .../tasks/:taskId {name?, size?} and .../subtasks/:subId {name} — rename / resize.
    // A rename leaves progress and history untouched (older Trail notes keep the old name). A resize
    // rescales the stage's slices, so it's logged like adding a task when the stage's progress moves.
    if (parts[5] === 'tasks' && method === 'PATCH' &&
        (parts.length === 7 || (parts.length === 9 && parts[7] === 'subtasks'))) {
      const task = hasTasks && stage.tasks.find((t) => t.id === parts[6]);
      if (!task) return send(res, 404, { error: 'That task is no longer in this stage.' });
      const item = parts.length === 7 ? task : task.subtasks && task.subtasks.find((u) => u.id === parts[8]);
      if (!item) return send(res, 404, { error: 'That smaller task is no longer there.' });
      const body = await readBody(req);
      const hasName = body.name !== undefined;
      const hasSize = body.size !== undefined;
      if (!hasName && !hasSize) return send(res, 400, { error: 'Send a new name or size.' });
      const name = hasName ? cleanTaskName(body.name) : item.name;
      if (!name) return send(res, 400, { error: parts.length === 7 ? 'Give the task a name.' : 'Give the smaller task a name.' });
      if (hasSize) {
        if (item !== task) return send(res, 400, { error: 'Smaller tasks share their task evenly, so they have no size.' });
        if (typeof body.size !== 'string' || !Object.hasOwn(SIZES, body.size)) return send(res, 400, { error: 'Pick a size: S, M, L or XL.' });
      }
      const size = hasSize ? body.size : sizeOf(item);
      if (name === item.name && size === sizeOf(item)) return send(res, 200, project);
      item.name = name;
      if (hasSize && size !== sizeOf(task)) {
        const from = stage.progress;
        if (size === 'm') delete task.size; else task.size = size;
        stageFromTasks(stage);
        if (stage.progress !== from) recordStage(project, stage, from, { note: `Resized: ${task.name} → ${size.toUpperCase()}`, kind: 'tasks' });
      }
      await saveDb();
      return send(res, 200, project);
    }

    // POST .../tasks/:taskId {done} — tick or untick; DELETE — remove the task
    if (parts[5] === 'tasks' && parts.length === 7 && (method === 'POST' || method === 'DELETE')) {
      const task = hasTasks && stage.tasks.find((t) => t.id === parts[6]);
      if (!task) return send(res, 404, { error: 'That task is no longer in this stage.' });
      const from = stage.progress;
      if (method === 'DELETE') {
        stage.tasks.splice(stage.tasks.indexOf(task), 1);
        if (stage.tasks.length) stageFromTasks(stage);
        else delete stage.tasks; // back to filling by hand, keeping the progress it had
        if (stage.progress !== from) recordStage(project, stage, from, { note: `Removed task: ${task.name}`, kind: 'tasks' });
      } else {
        if (task.subtasks && task.subtasks.length) return send(res, 400, { error: `“${task.name}” ticks itself when its smaller tasks are done.` });
        const done = (await readBody(req)).done !== false;
        if (task.done === done) return send(res, 200, project);
        task.done = done;
        task.doneAt = done ? now() : null;
        stageFromTasks(stage);
        recordStage(project, stage, from, { note: done ? task.name : `Unchecked: ${task.name}`, task: task.id, taskDone: done });
      }
      await saveDb();
      return send(res, 200, project);
    }

    // .../tasks/:taskId/subtasks[/:subId] — smaller tasks under a task (one level only)
    if (parts[5] === 'tasks' && parts[7] === 'subtasks' && (parts.length === 8 || parts.length === 9)) {
      const task = hasTasks && stage.tasks.find((t) => t.id === parts[6]);
      if (!task) return send(res, 404, { error: 'That task is no longer in this stage.' });
      const from = stage.progress;
      const log = (note, extra = { kind: 'tasks' }) => { if (stage.progress !== from || extra.sub) recordStage(project, stage, from, { note, ...extra }); };

      // POST .../subtasks {name} — add one; the task now ticks itself when they're all done
      if (parts.length === 8 && method === 'POST') {
        const name = cleanTaskName((await readBody(req)).name);
        if (!name) return send(res, 400, { error: 'Give the smaller task a name.' });
        const subs = task.subtasks || (task.subtasks = []);
        if (subs.length >= MAX_SUBTASKS) return send(res, 400, { error: `A task can hold up to ${MAX_SUBTASKS} smaller tasks.` });
        subs.push({ id: nextId(subs, 'u'), name, done: false });
        stageFromTasks(stage);
        log(`Added: ${name} (under ${task.name})`);
        await saveDb();
        return send(res, 201, project);
      }

      const sub = parts.length === 9 && task.subtasks && task.subtasks.find((u) => u.id === parts[8]);
      if (!sub) return send(res, 404, { error: 'That smaller task is no longer there.' });

      // DELETE .../subtasks/:subId — remove; the last one gone leaves the task ticked or not as it was
      if (method === 'DELETE') {
        task.subtasks.splice(task.subtasks.indexOf(sub), 1);
        if (!task.subtasks.length) delete task.subtasks;
        stageFromTasks(stage);
        log(`Removed: ${sub.name} (under ${task.name})`);
        await saveDb();
        return send(res, 200, project);
      }

      // POST .../subtasks/:subId {done} — tick or untick
      if (method === 'POST') {
        const done = (await readBody(req)).done !== false;
        if (sub.done === done) return send(res, 200, project);
        sub.done = done;
        sub.doneAt = done ? now() : null;
        stageFromTasks(stage);
        log(done ? `${task.name} › ${sub.name}` : `Unchecked: ${task.name} › ${sub.name}`, { task: task.id, sub: sub.id, taskDone: done });
        await saveDb();
        return send(res, 200, project);
      }
    }
    return send(res, 404, { error: 'Not found' });
  }

  const TASK_DRIVEN = 'This tracker fills up from its tasks.';
  const STAGE_DRIVEN = 'A journey fills up from its stages. Pick a stage to fill.';

  // /api/projects/:id/progress  — gone with plain projects; say where to fill instead
  if (parts[3] === 'progress' && parts.length === 4 && method === 'POST') {
    return send(res, 400, { error: project.tasks ? TASK_DRIVEN : STAGE_DRIVEN });
  }

  // /api/projects/:id/history/last — undo the most recent update
  if (parts[3] === 'history' && parts[4] === 'last' && method === 'DELETE') {
    if (project.tasks) return send(res, 400, { error: TASK_DRIVEN });
    const last = project.history[project.history.length - 1];
    if (!last || last.kind === 'start') return send(res, 400, { error: 'Nothing to undo.' });
    // journeys: put the stage back where it was and re-derive the overall potion
    if (last.kind === 'reshape') return send(res, 400, { error: "The last change reshaped the stages, which can't be undone. Edit the stages instead." });
    if (last.kind === 'tasks') return send(res, 400, { error: "The last change added or removed a task, which can't be undone." });
    const stage = project.stages.find((s) => s.id === last.stage);
    const task = stage && last.task && stage.tasks && stage.tasks.find((t) => t.id === last.task);
    const sub = task && last.sub && task.subtasks && task.subtasks.find((u) => u.id === last.sub);
    // undo a tick/untick (a task with smaller tasks re-derives its own tick in stageFromTasks)
    const target = last.sub ? sub : task;
    if (target) { target.done = !last.taskDone; target.doneAt = target.done ? now() : null; }
    if (stage && stage.tasks && stage.tasks.length) stageFromTasks(stage);
    else if (stage) stage.progress = last.stageFrom;
    project.history.pop();
    project.progress = journeyProgress(project);
    await saveDb();
    return send(res, 200, project);
  }

  return send(res, 404, { error: 'Not found' });
}

// ---------- static files ----------
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
};

async function serveStatic(req, res, url) {
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/') rel = '/index.html';
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR + path.sep)) { res.writeHead(403); return res.end('Forbidden'); }
  try {
    const data = await fsp.readFile(file);
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not found');
  }
}

// ---------- server ----------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  try {
    if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
    return await serveStatic(req, res, url);
  } catch (err) {
    console.error(err);
    send(res, 500, { error: err.message || 'Something went wrong' });
  }
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\n  Port ${PORT} is already in use — Grove is probably already running.`);
    console.error(`  Open http://localhost:${PORT}, or stop the other copy, or pick another port:`);
    console.error(`    PORT=4322 npm start\n`);
  } else {
    console.error(err);
  }
  process.exit(1);
});

ensureTemplatesFile();

const migrated = migratePlainProjects();
if (migrated) {
  // keep the untouched file next to it before the first rewrite
  const backup = DATA_FILE + '.before-journeys.bak';
  if (!fs.existsSync(backup)) fs.copyFileSync(DATA_FILE, backup);
  saveDb();
  console.log(`\n  Turned ${migrated} plain project${migrated === 1 ? '' : 's'} into journeys (old file kept at ${backup}).`);
}
if (migrateGrove()) saveDb();

server.listen(PORT, HOST, () => {
  console.log(`\n  🌲 Grove is growing at  http://localhost:${PORT}`);
  console.log(`     Edition:   ${EDITION}`);
  console.log(`     Data file: ${DATA_FILE}`);
  console.log(`     Routines:  ${TEMPLATES_FILE}`);
  console.log(`     Journal:   ${JOURNAL_FILE}`);
  console.log(`     Mind Space: ${MIND_FILE}\n`);
});
