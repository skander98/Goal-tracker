// Goal Tracker — main app
// Three layers, kept apart on purpose:
//   1. DATA   – the state object, load() and save()
//   2. LOGIC  – pure functions that answer questions about the data
//   3. UI     – render functions + event handlers
// Every interaction follows: tap → change state → save() → render()

import { startAuth } from './auth.js';

/* =====================================================================
   SETTINGS YOU CAN EDIT
   ===================================================================== */

// Progress-card messages. N is replaced with a number of tasks.
const MESSAGES = {
  noTasks:        'No tasks today',
  streak100:      'Consistency is the key, Proud of you',   // 100% two days or more in a row
  full100:        'You are a legend',                       // 100%
  // 76–99% shows PICTURE instead of text
  almost:         'Almost thereee, you can do it',           // 51–75%
  middle:         "well done, don't be hard on yourself",    // 26–50%
  freeSpirit:     "Smile, it's still a good day. Let's call it a Free Spirit Day", // 0–25% and late
  morningChamp:   'Morning Champion!',                       // nothing ticked, yesterday was 100%
  newDay:         "New day, N tasks waiting. Let's go!",     // nothing ticked
  goodStart:      'Good start, N tasks to go',               // 1–25%, not late
  planned:        'N tasks planned for this day',            // a future day
};

// Picture shown at 76–99%. Replace the file in /images (keep the name, or change it here).
const PICTURE = './images/picture.svg';

// If no task today has a time, the day counts as "late" from this time on.
const LATE_FALLBACK = '20:00';

const STORAGE_KEY = 'goal-tracker-v1';

/* =====================================================================
   1. DATA
   ===================================================================== */

const emptyState = () => ({
  version: 1,
  tasks: [],        // {id,title,repeat:'once'|'daily'|'weekly',date,weekdays:[1..7],startDate,endDate,time,goalId}
  goals: [],        // {id,name,target,unit,startDate,endDate,manualCount}
  completions: {},  // 'YYYY-MM-DD' -> [taskId, ...]
  skips: {},        // 'YYYY-MM-DD' -> [taskId, ...]
  settings: {},
});

let S = load();

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return normalise(JSON.parse(raw));
  } catch (e) { console.warn('Could not read saved data', e); }
  return emptyState();
}

function normalise(d) {
  const s = emptyState();
  return {
    ...s,
    tasks: Array.isArray(d.tasks) ? d.tasks : [],
    goals: Array.isArray(d.goals) ? d.goals : [],
    completions: d.completions && typeof d.completions === 'object' ? d.completions : {},
    skips: d.skips && typeof d.skips === 'object' ? d.skips : {},
    settings: d.settings && typeof d.settings === 'object' ? d.settings : {},
  };
}

function save() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(S)); }
  catch (e) { toast('Could not save — storage may be full'); }
}

/* =====================================================================
   DATE HELPERS — always LOCAL dates as 'YYYY-MM-DD'.
   Never use toISOString(): it converts to UTC and shifts days around midnight.
   ===================================================================== */

const pad = n => String(n).padStart(2, '0');
const key = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (k, n) => { const d = parse(k); d.setDate(d.getDate() + n); return key(d); };
const isoDay = k => parse(k).getDay() || 7;            // Mon=1 … Sun=7
const todayK = () => key(new Date());
const nowHM = () => { const n = new Date(); return `${pad(n.getHours())}:${pad(n.getMinutes())}`; };
const newId = () => Math.random().toString(36).slice(2, 10);

const WD = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const WDL = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const fmt = k => { const d = parse(k); return `${WD[isoDay(k)]} ${d.getDate()} ${MON[d.getMonth()].slice(0, 3)}`; };

/* =====================================================================
   2. LOGIC
   ===================================================================== */

// Does task t happen on day k?
function occurs(t, k) {
  if ((S.skips[k] || []).includes(t.id)) return false;
  if (t.repeat === 'once') return t.date === k;
  if (k < t.startDate || (t.endDate && k > t.endDate)) return false;
  return t.repeat === 'daily' || (t.weekdays || []).includes(isoDay(k));
}

const byTime = (a, b) => {
  const ta = a.time || '99', tb = b.time || '99';
  return ta < tb ? -1 : ta > tb ? 1 : a.title.localeCompare(b.title);
};
const tasksFor = k => S.tasks.filter(t => occurs(t, k)).sort(byTime);
const isDone = (k, id) => (S.completions[k] || []).includes(id);

function dayStat(k) {
  const ts = tasksFor(k);
  const d = ts.filter(t => isDone(k, t.id)).length;
  return { ts, p: ts.length, d, pct: ts.length ? Math.round(d / ts.length * 100) : 0 };
}

// "Late" = more than half of today's timed tasks are overdue and not ticked.
// No timed tasks → late from LATE_FALLBACK.
function isLate(k) {
  const { ts } = dayStat(k), hm = nowHM();
  const timed = ts.filter(t => t.time);
  if (!timed.length) return hm >= LATE_FALLBACK;
  return timed.filter(t => t.time < hm && !isDone(k, t.id)).length > timed.length / 2;
}

// Number of 100% days in a row ending on day k (days with no tasks are skipped).
function streakTo(k) {
  let n = 0;
  for (let i = 0; i < 1000; i++) {
    const s = dayStat(k);
    if (s.p && s.d < s.p) break;
    if (s.p) n++;
    k = addDays(k, -1);
    if (k < oldestDate()) break;
  }
  return n;
}
let _oldest = null;
function oldestDate() {
  if (_oldest) return _oldest;
  let o = todayK();
  for (const t of S.tasks) { const d = t.repeat === 'once' ? t.date : t.startDate; if (d && d < o) o = d; }
  return (_oldest = o);
}

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const withN = (txt, n) => txt.replace('N tasks', plural(n, 'task')).replace('N', n);

// Progress-card message. Rules are checked top to bottom; first match wins.
function message(k) {
  const s = dayStat(k), t = todayK(), left = s.p - s.d, isToday = k === t;
  if (!s.p) return { rule: 'No tasks', text: isToday ? MESSAGES.noTasks : 'No tasks this day' };
  if (s.pct === 100 && streakTo(k) >= 2) return { rule: `100% ${streakTo(k)} days in a row`, text: MESSAGES.streak100 };
  if (s.pct === 100) return { rule: '100%', text: MESSAGES.full100 };
  if (s.pct >= 76) return { rule: '76–99%', pic: true };
  if (s.pct >= 51) return { rule: '51–75%', text: MESSAGES.almost };
  if (s.pct >= 26) return { rule: '26–50%', text: MESSAGES.middle };
  if (k > t) return { rule: 'Planned day', text: withN(MESSAGES.planned, s.p) };
  if (k < t || isLate(k)) return { rule: '0–25% and late', text: MESSAGES.freeSpirit };
  const y = dayStat(addDays(t, -1));
  if (!s.d && y.p && y.pct === 100) return { rule: 'Yesterday was 100%', text: MESSAGES.morningChamp };
  if (!s.d) return { rule: 'Nothing ticked yet', text: withN(MESSAGES.newDay, left) };
  return { rule: '1–25%, not late', text: withN(MESSAGES.goodStart, left) };
}

// Goal progress = ticks of linked tasks inside the goal period + manual count.
function goalProgress(g) {
  let n = g.manualCount || 0;
  const ids = new Set(S.tasks.filter(t => t.goalId === g.id).map(t => t.id));
  for (const k in S.completions) {
    if (k < g.startDate || k > g.endDate) continue;
    for (const id of S.completions[k]) if (ids.has(id)) n++;
  }
  return n;
}

function currentStreak() {
  const t = todayK(), s = dayStat(t);
  return streakTo(s.p && s.d === s.p ? t : addDays(t, -1));
}

const repeatText = t => t.repeat === 'daily' ? 'Daily'
  : t.repeat === 'weekly' ? [...t.weekdays].sort().map(d => WD[d]).join(' ') : 'Once';

/* =====================================================================
   3. UI
   ===================================================================== */

const $ = s => document.querySelector(s);
// Escape anything the user typed before putting it into HTML.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const ICONS = {
  day: '<path d="M4 6h16M4 12h16M4 18h10"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  goals: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/>',
  stats: '<path d="M5 20V11M12 20V5M19 20v-6"/>',
  manage: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  out: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l-4-4 4-4M6 12h10"/>',
};
const icon = n => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n]}</svg>`;

let view = 'day';            // day | calendar | goals | stats | manage
let viewDate = todayK();     // the day shown in the Day view
let calMonth = todayK().slice(0, 7);
let menuOpen = false;
let form = null;             // the open task/goal form's state
let auth = { enabled: false, signOut: null };

/* ---------- header ---------- */
function header() {
  const titles = { calendar: 'Calendar', goals: 'Goals', stats: 'Stats', manage: 'Manage' };
  const burger = '<button class="hb" data-act="menu" aria-label="Open menu">☰</button>';
  if (view !== 'day') return `<div class="bar1">${burger}<h1>${titles[view]}</h1><span style="width:44px"></span></div>`;
  const d = parse(viewDate), isToday = viewDate === todayK();
  return `<div class="bar1">${burger}<h1>${isToday ? 'Today' : esc(WDL[isoDay(viewDate)])}</h1><span style="width:44px"></span></div>
    <div class="dnav">
      <button data-act="prev" aria-label="Previous day">‹</button>
      <div><div class="dnum display">${d.getDate()}</div><div class="dsub">${WDL[isoDay(viewDate)]} · ${MON[d.getMonth()]} ${d.getFullYear()}</div></div>
      <button data-act="next" aria-label="Next day">›</button>
    </div>
    ${isToday ? '' : '<div style="text-align:center;margin-top:6px"><button class="pill" data-act="today">Back to today</button></div>'}`;
}

/* ---------- Day view ---------- */
function viewDay() {
  const s = dayStat(viewDate), m = message(viewDate), isToday = viewDate === todayK();
  let nextLine = '';
  if (isToday && s.p) {
    const left = s.ts.filter(t => !isDone(viewDate, t.id));
    const nxt = left.find(t => t.time && t.time >= nowHM());
    if (left.length) nextLine = `<div class="card next"><i></i><span><b>${left.length} left</b>${nxt ? ` · next: ${esc(nxt.title)} at ${esc(nxt.time)}` : ''}</span></div>`;
  }
  const skipped = (S.skips[viewDate] || []).map(id => S.tasks.find(t => t.id === id)).filter(Boolean);
  const rows = s.ts.map(t => {
    const g = S.goals.find(x => x.id === t.goalId), done = isDone(viewDate, t.id);
    return `<div class="row ${done ? 'done' : ''}">
      <button class="chk" data-act="toggle" data-id="${esc(t.id)}" aria-pressed="${done}" aria-label="Tick ${esc(t.title)}">${CHECK}</button>
      <span class="time">${esc(t.time)}</span>
      <div class="ttl"><span>${esc(t.title)}</span><div class="meta">
        ${t.repeat !== 'once' ? `<span class="tag">${esc(repeatText(t))}</span>` : ''}
        ${g ? `<span class="tag g">${esc(g.name)}</span>` : ''}</div></div>
      ${t.repeat !== 'once' ? `<button class="ico" data-act="skip" data-id="${esc(t.id)}">Skip</button>` : ''}
      <button class="ico" data-act="editTask" data-id="${esc(t.id)}">Edit</button>
    </div>`;
  }).join('');

  return `<div class="card pc">
      <div class="top"><span class="small">${isToday ? 'Today' : esc(fmt(viewDate))}${s.p ? ` · ${s.d} of ${s.p} done` : ''}</span><span class="pct display">${s.p ? s.pct + '%' : '–'}</span></div>
      <div class="track"><i style="width:${s.pct}%"></i></div>
      ${m.pic ? `<img class="pic" src="${PICTURE}" alt="Almost there!">` : `<div class="msg">${esc(m.text)}</div>`}
    </div>
    ${nextLine}
    <div class="list">${rows || `<div class="empty">No tasks for this day.<br>Add one below.</div>`}</div>
    <form class="add" id="quick"><input id="qt" placeholder="Add a task for ${isToday ? 'today' : 'this day'}…" maxlength="100" autocomplete="off" aria-label="New task"><button class="btn">Add</button></form>
    <button class="btn ghost wide" data-act="newTask">Repeat / time / goal…</button>
    ${skipped.length ? `<p class="small">Skipped: ${skipped.map(t => `${esc(t.title)} <button class="ico" data-act="unskip" data-id="${esc(t.id)}">Undo</button>`).join(' ')}</p>` : ''}`;
}

/* ---------- Calendar ---------- */
function viewCalendar() {
  const [y, mo] = calMonth.split('-').map(Number);
  const first = key(new Date(y, mo - 1, 1)), days = new Date(y, mo, 0).getDate(), lead = isoDay(first) - 1, t = todayK();
  let cells = WD.slice(1).map(d => `<div class="h">${d}</div>`).join('');
  for (let i = 0; i < lead; i++) cells += '<button class="out" tabindex="-1" aria-hidden="true"></button>';
  for (let i = 1; i <= days; i++) {
    const k = key(new Date(y, mo - 1, i)), s = dayStat(k);
    let cls = '';
    if (s.p && k <= t) cls = s.pct === 100 ? 'full' : s.pct > 0 ? 'part' : 'zero';
    const sub = s.p ? (k <= t ? s.pct + '%' : '• ' + s.p) : '';
    cells += `<button class="${cls} ${k === t ? 'tod' : ''}" data-act="openDay" data-k="${k}" aria-label="${fmt(k)}: ${s.p ? s.d + ' of ' + s.p + ' done' : 'no tasks'}">${i}<small>${sub}</small></button>`;
  }
  return `<div class="card">
      <div class="mhead"><button class="btn ghost" data-act="monthPrev" aria-label="Previous month">‹</button><b>${MON[mo - 1]} ${y}</b><button class="btn ghost" data-act="monthNext" aria-label="Next month">›</button></div>
      <div class="cal">${cells}</div>
      <div class="legend"><span><i style="background:var(--red)"></i>100%</span><span><i style="background:var(--tint)"></i>Part done</span><span><i style="border:2px solid var(--red)"></i>0%</span><span>• 2 = tasks planned</span></div>
    </div>
    <p class="small">Tap a day to see its result or plan tasks for it.</p>`;
}

/* ---------- Goals ---------- */
function viewGoals() {
  const t = todayK();
  const cards = S.goals.map(g => {
    const p = goalProgress(g), pc = Math.min(100, p / g.target * 100);
    const linked = S.tasks.filter(x => x.goalId === g.id).length;
    const when = t < g.startDate ? 'Starts ' + fmt(g.startDate) : t > g.endDate ? 'Ended'
      : plural(Math.round((parse(g.endDate) - parse(t)) / 864e5), 'day') + ' left';
    return `<div class="card">
      <div style="display:flex;justify-content:space-between;gap:8px"><b>${esc(g.name)}</b><span class="small">${fmt(g.startDate)} – ${fmt(g.endDate)}</span></div>
      <div style="margin-top:8px"><span class="big display">${p}</span> <span class="small">/ ${esc(g.target)} ${esc(g.unit)}</span></div>
      <div class="track"><i style="width:${pc}%"></i></div>
      <div class="small">${p >= g.target ? 'Reached!' : Math.round(pc) + '%'} · ${when} · ${plural(linked, 'linked task')}</div>
      <div class="add" style="margin-top:8px">
        <button class="btn ghost" data-act="goalMinus" data-id="${esc(g.id)}" ${(g.manualCount || 0) < 1 ? 'disabled' : ''} aria-label="Minus one">−1</button>
        <button class="btn" data-act="goalPlus" data-id="${esc(g.id)}" aria-label="Plus one">+1</button>
        <span style="flex:1"></span><button class="ico" data-act="editGoal" data-id="${esc(g.id)}">Edit</button>
      </div></div>`;
  }).join('');
  return (cards || `<div class="list"><div class="empty">No goals yet. A goal has a target and a period, like “Run 12 times in December”. Link tasks to it and every tick counts.</div></div>`)
    + '<button class="btn red wide" data-act="newGoal">New goal</button>';
}

/* ---------- Stats ---------- */
function viewStats() {
  const t = todayK(), monday = addDays(t, 1 - isoDay(t));
  let wp = 0, wd = 0, rows = '';
  for (let i = 0; i < 7; i++) {
    const k = addDays(monday, i), s = dayStat(k), future = k > t;
    if (!future) { wp += s.p; wd += s.d; }
    rows += `<div class="wk"><b style="font-weight:${k === t ? 700 : 500}">${WD[i + 1]} ${parse(k).getDate()}</b>
      <div class="track"><i style="width:${future ? 0 : s.pct}%"></i></div>
      <span>${future ? '–' : s.p ? s.d + '/' + s.p : 'none'}</span></div>`;
  }
  // Empty days: only count days since you started using the app
  let empty = 0;
  for (let i = 0; i < 30; i++) {
    const k = addDays(t, -i);
    if (k < S.settings.firstUse) break;
    if (!dayStat(k).p) empty++;
  }
  const reps = S.tasks.filter(x => x.repeat !== 'once').map(x => {
    let p = 0, d = 0;
    for (let i = 0; i < 30; i++) { const k = addDays(t, -i); if (occurs(x, k)) { p++; if (isDone(k, x.id)) d++; } }
    return { x, p, d };
  }).filter(r => r.p);
  return `<div class="kpis">
      <div class="card"><div class="small">This week</div><div class="big display">${wp ? Math.round(wd / wp * 100) : 0}%</div></div>
      <div class="card"><div class="small">Streak</div><div class="big display">${currentStreak()}</div><div class="small">100% days</div></div>
      <div class="card"><div class="small">Empty days</div><div class="big display">${empty}</div><div class="small">last 30</div></div>
    </div>
    <div class="card"><b>Week of ${fmt(monday)}</b><div style="margin-top:6px">${rows}</div></div>
    <h3>Repeating tasks · last 30 days</h3>
    ${reps.length ? `<div class="card" style="padding:4px 8px"><table><thead><tr><th>Task</th><th style="text-align:right">Done</th><th style="text-align:right">Rate</th></tr></thead><tbody>
      ${reps.map(r => `<tr><td>${esc(r.x.title)}</td><td class="n">${r.d}/${r.p}</td><td class="n">${Math.round(r.d / r.p * 100)}%</td></tr>`).join('')}
      </tbody></table></div>` : '<div class="list"><div class="empty">Stats for daily and weekly tasks appear here.</div></div>'}`;
}

/* ---------- Manage ---------- */
function viewManage() {
  const t = todayK();
  const recurring = S.tasks.filter(x => x.repeat !== 'once' && !(x.endDate && x.endDate < t));
  const upcoming = S.tasks.filter(x => x.repeat === 'once' && x.date >= t).sort((a, b) => a.date < b.date ? -1 : 1);
  const li = x => `<div class="row"><div class="ttl"><span>${esc(x.title)}</span><div class="meta">
      <span class="tag">${esc(x.repeat === 'once' ? fmt(x.date) : repeatText(x))}</span>${x.time ? `<span class="tag">${esc(x.time)}</span>` : ''}</div></div>
      <button class="ico" data-act="editTask" data-id="${esc(x.id)}">Edit</button></div>`;
  return `<h3>Repeating tasks</h3><div class="list">${recurring.map(li).join('') || '<div class="empty">None yet.</div>'}</div>
    <button class="btn red wide" data-act="newTask">New task</button>
    <h3>Upcoming one-off tasks</h3><div class="list">${upcoming.map(li).join('') || '<div class="empty">None.</div>'}</div>
    <h3>Backup</h3>
    <div class="card"><p class="small" style="margin-top:0">Your data lives only on this phone. Export a backup now and then, and keep it in Files or iCloud Drive. Deleting the app's icon deletes its data.</p>
      <div class="add"><button class="btn" data-act="export">Export backup</button><button class="btn ghost" data-act="import">Import backup</button></div></div>`;
}

/* ---------- menu & render ---------- */
function menuHtml() {
  const items = [['day', 'Today'], ['calendar', 'Calendar'], ['goals', 'Goals'], ['stats', 'Stats'], ['manage', 'Manage']];
  return `<b class="display">Goal Tracker</b>
    ${items.map(([k, l]) => `<button data-act="go" data-v="${k}" aria-current="${view === k}">${icon(k)}${l}</button>`).join('')}
    <span class="sp"></span>
    ${auth.enabled && auth.signOut ? `<button data-act="signOut">${icon('out')}Sign out</button>` : ''}`;
}

function render() {
  $('#hdr').innerHTML = header();
  const views = { day: viewDay, calendar: viewCalendar, goals: viewGoals, stats: viewStats, manage: viewManage };
  $('#main').innerHTML = views[view]();
  $('#menu').innerHTML = menuHtml();
  $('#drawer').classList.toggle('open', menuOpen);
  $('#drawer').setAttribute('aria-hidden', String(!menuOpen));
}

/* ---------- forms (bottom sheet) ---------- */
function openSheet(html) {
  $('#sheetBody').innerHTML = html;
  $('#sheet').hidden = false;
  $('#sheetBody input')?.focus();
}
function closeSheet() { $('#sheet').hidden = true; form = null; }

function taskForm(t) {
  form = { type: 'task', id: t ? t.id : null, repeat: t ? t.repeat : 'once', days: t?.weekdays ? [...t.weekdays] : [isoDay(viewDate)] };
  const goalOpts = S.goals.map(g => `<option value="${esc(g.id)}" ${t && t.goalId === g.id ? 'selected' : ''}>${esc(g.name)}</option>`).join('');
  openSheet(`<form id="taskForm"><h4>${t ? 'Edit task' : 'New task'}</h4>
    <label for="tTitle">Title</label><input id="tTitle" maxlength="100" required value="${esc(t ? t.title : ($('#qt')?.value || ''))}">
    <label>Repeat</label><div class="seg" id="seg">${['once', 'daily', 'weekly'].map(r => `<button type="button" data-r="${r}">${r[0].toUpperCase() + r.slice(1)}</button>`).join('')}</div>
    <div id="daysWrap"><label>Days</label><div class="days" id="days"></div></div>
    <div id="dateWrap"><label for="tDate">Date</label><input type="date" id="tDate" value="${esc(t && t.repeat === 'once' ? t.date : viewDate)}"></div>
    <div class="two">
      <div><label for="tTime">Time (optional)</label><input type="time" id="tTime" value="${esc(t ? t.time : '')}"></div>
      <div><label for="tGoal">Goal</label><select id="tGoal"><option value="">None</option>${goalOpts}</select></div>
    </div>
    <div class="acts">${t ? '<button type="button" class="btn warn" data-act="deleteTask">Delete</button>' : ''}<span class="sp"></span>
      <button type="button" class="btn ghost" data-act="closeSheet">Cancel</button><button class="btn red">Save</button></div></form>`);
  syncTaskForm();
}
function syncTaskForm() {
  document.querySelectorAll('#seg button').forEach(b => b.classList.toggle('on', b.dataset.r === form.repeat));
  $('#daysWrap').hidden = form.repeat !== 'weekly';
  $('#dateWrap').hidden = form.repeat !== 'once';
  $('#days').innerHTML = [1, 2, 3, 4, 5, 6, 7].map(d =>
    `<button type="button" data-d="${d}" class="${form.days.includes(d) ? 'on' : ''}" aria-pressed="${form.days.includes(d)}">${WD[d].slice(0, 2)}</button>`).join('');
}

function goalForm(g) {
  const t = todayK(), d = parse(t);
  form = { type: 'goal', id: g ? g.id : null };
  openSheet(`<form id="goalForm"><h4>${g ? 'Edit goal' : 'New goal'}</h4>
    <label for="gName">Goal</label><input id="gName" maxlength="80" required value="${esc(g ? g.name : '')}">
    <div class="two">
      <div><label for="gTarget">Target</label><input id="gTarget" type="number" min="1" inputmode="numeric" required value="${esc(g ? g.target : 10)}"></div>
      <div><label for="gUnit">Unit</label><input id="gUnit" maxlength="20" value="${esc(g ? g.unit : 'times')}"></div>
    </div>
    <div class="two">
      <div><label for="gStart">Start</label><input type="date" id="gStart" required value="${esc(g ? g.startDate : t)}"></div>
      <div><label for="gEnd">End</label><input type="date" id="gEnd" required value="${esc(g ? g.endDate : key(new Date(d.getFullYear(), d.getMonth() + 1, 0)))}"></div>
    </div>
    <div class="acts">${g ? '<button type="button" class="btn warn" data-act="deleteGoal">Delete</button>' : ''}<span class="sp"></span>
      <button type="button" class="btn ghost" data-act="closeSheet">Cancel</button><button class="btn red">Save</button></div></form>`);
}

/* ---------- backup ---------- */
async function exportBackup() {
  const json = JSON.stringify(S, null, 2);
  const name = `goal-tracker-backup-${todayK()}.json`;
  const file = new File([json], name, { type: 'application/json' });
  // On iPhone the share sheet lets you "Save to Files"
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Goal Tracker backup' }); return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

async function importBackup(file) {
  try {
    const d = JSON.parse(await file.text());
    if (!Array.isArray(d.tasks) || !Array.isArray(d.goals)) throw new Error('bad file');
    S = normalise(d); _oldest = null;
    if (!S.settings.firstUse) S.settings.firstUse = oldestDate();
    save(); render();
    toast('Backup imported');
  } catch (e) { toast('That file is not a Goal Tracker backup'); }
}

/* ---------- events ---------- */
let toastTimer;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), 3500);
}

function onClick(e) {
  // segmented control + weekday chips inside the task form
  const r = e.target.closest('[data-r]'), dchip = e.target.closest('[data-d]');
  if (r && form) { form.repeat = r.dataset.r; syncTaskForm(); return; }
  if (dchip && form) { const n = +dchip.dataset.d; form.days = form.days.includes(n) ? form.days.filter(x => x !== n) : [...form.days, n]; syncTaskForm(); return; }
  if (e.target.id === 'sheet') { closeSheet(); return; }

  const b = e.target.closest('[data-act]');
  if (!b) return;
  const a = b.dataset.act, id = b.dataset.id;
  let changed = false;

  switch (a) {
    case 'menu': menuOpen = true; break;
    case 'closeMenu': menuOpen = false; break;
    case 'go': view = b.dataset.v; if (view === 'day') viewDate = todayK(); menuOpen = false; window.scrollTo(0, 0); break;
    case 'prev': viewDate = addDays(viewDate, -1); break;
    case 'next': viewDate = addDays(viewDate, 1); break;
    case 'today': viewDate = todayK(); break;
    case 'openDay': viewDate = b.dataset.k; view = 'day'; break;
    case 'monthPrev': case 'monthNext': {
      const [y, m] = calMonth.split('-').map(Number);
      calMonth = key(new Date(y, m - 1 + (a === 'monthNext' ? 1 : -1), 1)).slice(0, 7);
      break;
    }
    case 'toggle': {
      const list = S.completions[viewDate] || (S.completions[viewDate] = []);
      const i = list.indexOf(id);
      i < 0 ? list.push(id) : list.splice(i, 1);
      if (!list.length) delete S.completions[viewDate];
      changed = true; break;
    }
    case 'skip': (S.skips[viewDate] || (S.skips[viewDate] = [])).push(id); toast('Skipped for this day only'); changed = true; break;
    case 'unskip': S.skips[viewDate] = S.skips[viewDate].filter(x => x !== id); if (!S.skips[viewDate].length) delete S.skips[viewDate]; changed = true; break;
    case 'newTask': taskForm(null); return;
    case 'editTask': taskForm(S.tasks.find(t => t.id === id)); return;
    case 'newGoal': goalForm(null); return;
    case 'editGoal': goalForm(S.goals.find(g => g.id === id)); return;
    case 'goalPlus': case 'goalMinus': {
      const g = S.goals.find(x => x.id === id);
      g.manualCount = Math.max(0, (g.manualCount || 0) + (a === 'goalPlus' ? 1 : -1));
      changed = true; break;
    }
    case 'closeSheet': closeSheet(); return;
    case 'deleteTask': {
      const t = S.tasks.find(x => x.id === form.id), tk = todayK();
      // Repeating task that already has history → stop it yesterday, keep its past ticks.
      if (t.repeat !== 'once' && t.startDate < tk) { t.endDate = addDays(tk, -1); toast('Stopped repeating — past ticks stay in your stats'); }
      else S.tasks = S.tasks.filter(x => x !== t);
      closeSheet(); changed = true; break;
    }
    case 'deleteGoal':
      S.goals = S.goals.filter(g => g.id !== form.id);
      S.tasks.forEach(t => { if (t.goalId === form.id) t.goalId = ''; });
      closeSheet(); changed = true; break;
    case 'export': exportBackup(); return;
    case 'import': $('#importFile').click(); return;
    case 'signOut': menuOpen = false; auth.signOut?.(); break;
  }
  if (changed) { _oldest = null; save(); }
  render();
}

function onSubmit(e) {
  e.preventDefault();
  const f = e.target;
  if (f.id === 'quick') {
    const v = $('#qt').value.trim();
    if (!v) return;
    S.tasks.push({ id: newId(), title: v, repeat: 'once', date: viewDate, time: '', goalId: '' });
    save(); _oldest = null; render(); $('#qt').focus();
  }
  if (f.id === 'taskForm') {
    const title = $('#tTitle').value.trim();
    if (!title) return;
    if (form.repeat === 'weekly' && !form.days.length) { toast('Pick at least one day'); return; }
    const v = { title, repeat: form.repeat, time: $('#tTime').value, goalId: $('#tGoal').value };
    if (form.repeat === 'once') v.date = $('#tDate').value || viewDate;
    else v.weekdays = form.repeat === 'weekly' ? [...form.days].sort() : [];
    if (form.id) {
      const t = S.tasks.find(x => x.id === form.id);
      Object.assign(t, v);
      if (v.repeat !== 'once' && !t.startDate) { t.startDate = todayK(); t.endDate = ''; }
    } else {
      S.tasks.push({ id: newId(), ...v, ...(v.repeat !== 'once' ? { startDate: viewDate < todayK() ? viewDate : todayK(), endDate: '' } : {}) });
    }
    closeSheet(); _oldest = null; save(); render();
  }
  if (f.id === 'goalForm') {
    const v = {
      name: $('#gName').value.trim(),
      target: Math.max(1, Math.round(+$('#gTarget').value || 1)),
      unit: $('#gUnit').value.trim(),
      startDate: $('#gStart').value, endDate: $('#gEnd').value,
    };
    if (!v.name || !v.startDate || !v.endDate) return;
    if (v.endDate < v.startDate) { toast('The end date must be after the start'); return; }
    if (form.id) Object.assign(S.goals.find(g => g.id === form.id), v);
    else S.goals.push({ id: newId(), manualCount: 0, ...v });
    closeSheet(); save(); render();
  }
}

document.addEventListener('click', onClick);
document.addEventListener('submit', onSubmit);
document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeSheet(); menuOpen = false; render(); } });
$('#importFile').addEventListener('change', e => { const f = e.target.files[0]; if (f) importBackup(f); e.target.value = ''; });

/* ---------- new day at midnight ---------- */
let lastDay = todayK();
function checkClock() {
  const t = todayK();
  if (t !== lastDay) { if (viewDate === lastDay) viewDate = t; lastDay = t; }
  // Re-render the Day view so "late" and "next" stay current, unless the user is typing.
  if ($('#sheet').hidden && document.activeElement?.id !== 'qt' && view === 'day') render();
}
setInterval(checkClock, 60_000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkClock(); });

/* ---------- start ---------- */
if (!S.settings.firstUse) { S.settings.firstUse = todayK(); save(); }
render();
startAuth().then(a => { auth = a; render(); });

// Offline support: register the service worker
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(e => console.warn('SW failed', e)));
}
