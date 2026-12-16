const GAS_URL = "https://script.google.com/macros/s/AKfycby0IiEHNm_6S0OFkxiAWes4zTlO3tZelE-sDk5r3QL4pgcxkArD4fAMhWn8gKGQfhH2mA/exec";

const $ = (s) => document.querySelector(s);

/* ---------- device storage ---------- */
const ls = {
  get: (k, d = "") => { try { return localStorage.getItem(k) ?? d; } catch (e) { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} },
  del: (k) => { try { localStorage.removeItem(k); } catch (e) {} }
};
// Session token (from the passphrase login) is kept on this device only
const TOKEN_KEY = "tracker_token";
const store = { get: () => ls.get(TOKEN_KEY), set: (v) => ls.set(TOKEN_KEY, v), clear: () => ls.del(TOKEN_KEY) };

let S = null;          // all data from the sheet
let loadError = "";    // last load failure, shown on screen
let locked = false;    // true while the sign-in screen is showing
let loginMsg = "";     // message on the sign-in screen
let view = "home";
let cat = "ALL";       // to-do category filter
let showDone = false;  // show finished to-dos

function lockOut(msg) { store.clear(); S = null; locked = true; loginMsg = msg || ""; }

// Calls Apps Script backend over HTTP from GitHub Pages
const run = async (fn, ...args) => {
  const res = await fetch(GAS_URL, { method: "POST", body: JSON.stringify({ fn, args, token: store.get() }) });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); }
  catch (e) { throw new Error("The Apps Script sent back a web page instead of data. Check that the latest version is deployed and access is set to Anyone."); }
  if (json.status === "error") {
    if (json.error === "UNAUTHORIZED") { lockOut("Your session ended. Please sign in again."); throw new Error("Signed out"); }
    throw new Error(json.error);
  }
  return json.data;
};

/* ---------- formatting ---------- */
const PESO = new Intl.NumberFormat("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const peso = (n) => "₱" + PESO.format(Number(n || 0));
const parseNum = (s) => Number(String(s).replace(/[^0-9.\-]/g, "")) || 0;
const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s) => (s == null ? "" : String(s).replace(/[&<>"']/g, (c) => ESC[c]));
const compact = (n) => (Math.abs(n) >= 1000 ? (n / 1000).toFixed(1).replace(/\.0$/, "") + "k" : String(Math.round(n)));
const errMsg = (e, d) => String((e && e.message) || d);

const p2 = (n) => String(n).padStart(2, "0");
const isoOf = (d) => d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate());
const parseLocal = (iso) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d); };
// Any date the sheet sends -> "YYYY-MM-DD" (plain dates are kept as-is, so no time-zone shift)
const niceIso = (str) => {
  if (!str) return "";
  const s = String(str);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const d = new Date(s);
  return isNaN(d.getTime()) ? "" : isoOf(d);
};
const niceDate = (iso) => (iso ? parseLocal(iso).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" }) : "");
const byRow = (list, row) => (list || []).find((i) => i.row === row);
const plural = (n, w) => n + " " + w + (n === 1 ? "" : "s");

/* ---------- styles for the budget parts (replaces long inline styles) ---------- */
document.head.insertAdjacentHTML("beforeend", `<style>
.tk-hd{display:flex;justify-content:space-between;align-items:center;gap:8px}
.tk-hd.tk-base{align-items:baseline}
.tk-hd .tk-r{display:flex;align-items:center;gap:8px}
.tk-tag{font-size:12px;color:var(--mute)}
.tk-mini{padding:6px 14px;font-size:13px}
.tk-sum{font-family:var(--serif);font-size:34px;font-weight:700;letter-spacing:-.02em;line-height:1.1;margin-top:8px}
.tk-note{font-size:13px;color:var(--mute);margin-top:2px}
.tk-lbl{margin-top:12px;font-size:13px;font-weight:600;color:var(--mute)}
.tk-ux{padding:4px 10px;font-size:12px;border-radius:10px}
.tk-bi{display:flex;align-items:center;justify-content:space-between;padding:10px 0;border-bottom:1px solid var(--line);gap:12px}
.tk-chk{width:26px;height:26px;min-width:26px;border-radius:8px;background:transparent;border:2px solid var(--accent);display:flex;align-items:center;justify-content:center;cursor:pointer;color:var(--accent-ink);font-size:14px;font-weight:bold;padding:0;outline:none}
.tk-done .tk-chk{background:var(--accent)}
.tk-main{flex:1;min-width:0}
.tk-name{font-size:14.5px;font-weight:700;text-transform:uppercase;letter-spacing:.03em;color:var(--ink)}
.tk-pct{font-size:12px;color:var(--mute);margin-top:2px}
.tk-right,.tk-btns{display:flex;align-items:center;gap:8px}
.tk-btns{gap:2px}
.tk-amt{font-size:15px;font-weight:700;white-space:nowrap;color:var(--ink)}
.tk-done .tk-name,.tk-done .tk-amt{text-decoration:line-through;opacity:.5}
.tk-done .tk-amt{color:var(--mute)}
.tk-log{background:var(--soft);color:var(--accent-text,var(--accent));border:none;padding:4px 8px;border-radius:6px;font-size:11px;font-weight:700;cursor:pointer}
.tk-edit{background:transparent;border:none;cursor:pointer;color:var(--mute);font-size:16px;padding:4px 6px;display:flex;align-items:center;justify-content:center;outline:none}
.tk-act{display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid var(--line);font-size:13.5px}
.tk-act span:first-child{color:var(--ink);font-weight:500}
.tk-act span:last-child{color:var(--mute);font-size:12px;white-space:nowrap;margin-left:8px}
.tk-hnote{font-size:12.5px;color:var(--mute);margin:0 0 8px}
.tk-hlist{max-height:62vh;overflow:auto;margin:4px 0 8px}
.tk-hg{border-bottom:1px solid var(--line)}
.tk-hg summary{display:flex;justify-content:space-between;align-items:baseline;gap:8px;padding:10px 0;cursor:pointer;list-style:none}
.tk-hg summary::-webkit-details-marker{display:none}
.tk-hg summary b{text-transform:uppercase;letter-spacing:.03em;font-size:14px}
.tk-hg summary span{font-size:12px;color:var(--mute);white-space:nowrap}
.tk-hrow{display:flex;justify-content:space-between;gap:10px;padding:8px 0 8px 10px;border-top:1px dashed var(--line);font-size:13.5px}
.tk-hrow small{display:block;color:var(--mute);font-size:12px;margin-top:2px}
.tk-hamt{white-space:nowrap;font-weight:600}
.sheet label.tk-chkbox{display:flex;align-items:center;gap:10px;font-size:14px}
.sheet label.tk-chkbox input{width:18px;height:18px;margin:0;flex:none}
.sheet .tk-text{font-size:13.5px;color:var(--mute);margin:0 0 12px}
</style>`);

/* ---------- loading ---------- */
async function load() {
  if (!store.get()) { locked = true; S = null; render(); return; }
  locked = false;
  render();
  try {
    // Both requests go out together; the repay card is optional
    const [all, repay] = await Promise.all([run("getAll"), run("getRepay").catch(() => null)]);
    S = all; S.repay = repay;
    loadError = "";
  } catch (e) {
    if (!locked) {
      loadError = errMsg(e, e);
      toast("Couldn’t reach the sheet. Check your connection and refresh.");
    }
  }
  render();
}
$("#refresh").onclick = () => { S = null; loadError = ""; load(); };

/* ---------- shell ---------- */
const VIEWS = { home: renderHome, salary: renderSalary, debts: renderDebts, budget: renderBudget, savings: renderSavings, todo: renderTodo };
function render() {
  document.querySelectorAll("#nav button").forEach((b) => b.classList.toggle("on", b.dataset.v === view));
  const el = $("#app");
  if (locked) { el.innerHTML = loginHtml(); bindLogin(); return; }
  if (!S) {
    el.innerHTML = loadError
      ? '<div class="card err">Couldn’t load your data: ' + esc(loadError) + '<br><br>Tap ⟳ to try again.</div>'
      : '<div class="empty">Loading your tracker…</div>';
    return;
  }
  try {
    const d = S.dashboard;
    const subEl = $("#sub");
    if (subEl && d && !d.error && d.title) subEl.textContent = d.title.replace(/[🌸]/gu, "").replace(/^\s*FINANCIAL DASHBOARD\s*/i, "").replace(/[()]/g, "").trim();
    el.innerHTML = VIEWS[view]() + '<div style="text-align:center;margin:8px 0 24px"><button class="btn ghost" id="signout" data-a="signout">Sign out</button></div>';
  } catch (err) {
    console.error(err);
    el.innerHTML = '<div class="card err">This tab hit an error while drawing: ' + esc(err && err.message) + '</div>';
  }
}
$("#nav").onclick = (e) => {
  const b = e.target.closest("button[data-v]");
  if (b) { view = b.dataset.v; render(); window.scrollTo(0, 0); }
};

function errCard(x) {
  return '<div class="card err">This tab didn’t load' + (x && x.error ? ": " + esc(x.error) : ".") + "</div>";
}
function loginHtml() {
  return `<div class="card" style="margin-top:28px">
    <h2>Sign in</h2>
    <p class="muted" style="margin:0 0 12px">Enter your passphrase to open the tracker.</p>
    ${loginMsg ? `<p class="err" role="alert" style="margin:0 0 10px">${esc(loginMsg)}</p>` : ""}
    <label for="pw" class="muted" style="display:block;font-size:13.5px">Passphrase</label>
    <input id="pw" type="password" autocomplete="current-password" style="display:block;width:100%;margin:4px 0 14px;padding:11px 12px;border-radius:12px;border:1px solid var(--line);background:var(--bg);font-size:16px">
    <button class="btn" id="pw-go" style="width:100%">Unlock</button>
  </div>`;
}
function bindLogin() {
  const go = $("#pw-go"), pw = $("#pw");
  const submit = async () => {
    const v = pw.value;
    if (!v) { pw.focus(); return; }
    go.disabled = true; go.textContent = "Checking…";
    try {
      const token = await run("login", v);
      store.set(token); locked = false; loginMsg = ""; load();
    } catch (e) {
      loginMsg = errMsg(e, "Couldn’t sign in."); render();
    }
  };
  go.onclick = submit;
  pw.onkeydown = (e) => { if (e.key === "Enter") submit(); };
  pw.focus();
}

function toast(msg) {
  const t = $("#toast");
  t.textContent = msg; t.style.display = "block";
  clearTimeout(toast.t); toast.t = setTimeout(() => (t.style.display = "none"), 3200);
}

/* ---------- home ---------- */
const tableCard = (title, head, rows) =>
  `<div class="card"><h2>${title}</h2><div class="scroll"><table><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr>${rows}</table></div></div>`;

function renderHome() {
  const d = S.dashboard;
  if (!d || d.error) return errCard(d);
  const s = d.summary || {};
  let html = `
  <div class="card hero">
    <div class="sub">Net gain</div>
    <div class="big">${esc(s.net || "–")}</div>
    <div class="sub">${esc(s.retained || "")}</div>
    <div class="stats">
      <div class="stat"><b>${esc(s.income || "–")}</b><span>Total income</span></div>
      <div class="stat"><b>${esc(s.expenses || "–")}</b><span>Total expenses</span></div>
    </div>
    <div class="sub" style="margin-top:12px">${esc(s.periods || "")} · ${esc(s.ratio || "")} expense ratio</div>
  </div>`;

  if (d.months.length) {
    const nets = d.months.map((m) => parseNum(m.net));
    const max = Math.max(...nets, 1);
    html += `<div class="card"><h2>Net gain per month</h2><div class="chart" style="justify-content:space-between;">` +
      d.months.map((m, i) => {
        const parts = m.month.split(" ");
        const label = parts[0].slice(0, 3) + (parts[1] ? " ’" + parts[1].slice(-2) : "");
        return `<div class="col" style="flex:1; min-width:34px;"><em>${compact(nets[i])}</em><i style="height:${Math.max(2, (nets[i] / max) * 100)}px"></i><span>${esc(label)}</span></div>`;
      }).join("") + `</div></div>`;
  }

  if (d.categories.length) {
    const top = parseNum(d.categories[0].amount) || 1;
    html += `<div class="card"><h2>Top Expenses</h2>` +
      d.categories.map((c) => `
      <div class="cat"><span class="n">${esc(c.rank)}</span><span>${esc(c.name)}</span><b>${esc(c.amount)} <span class="muted" style="font-weight:400">${esc(c.pct)}</span></b>
        <div class="bar"><i style="width:${Math.min(100, (parseNum(c.amount) / top) * 100)}%"></i></div></div>`).join("") + `</div>`;
  }

  if (d.months.length) {
    html += tableCard("By month", ["Month", "Income", "Expenses", "Net gain", "Kept"],
      d.months.map((m) => `<tr><td>${esc(m.month)}</td><td>${esc(m.income)}</td><td>${esc(m.expenses)}</td><td><b>${esc(m.net)}</b></td><td>${esc(m.retPct)}</td></tr>`).join(""));
  }
  if (d.periods.length) {
    html += tableCard("Every pay period", ["Pay date", "Income", "Expenses", "Net gain", "Status"],
      d.periods.map((p) => `<tr><td>${esc(p.date)}</td><td>${esc(p.income)}</td><td>${esc(p.expenses)}</td><td><b>${esc(p.net)}</b></td><td><span class="pill ${p.status === "PAID" ? "ok" : ""}">${esc(p.status)}</span></td></tr>`).join(""));
  }
  return html;
}

/* ---------- expected salary ---------- */
function renderSalary() {
  const s = S.salary;
  if (!s || s.error) return errCard(s);
  const cut = s.expected - s.deducted;
  return `
  <div class="card hero">
    <div class="hero-head">
      <div class="hero-meta">
        <span class="role">${esc(s.role)}</span>
        <span class="date-range">${esc(s.start)} – ${esc(s.end)}</span>
      </div>
            <button class="btn ghost" data-a="sal-edit-dates">Edit</button>
    </div>
    <div class="big">${peso(s.deducted)}</div>
    <div class="sub" style="margin-top:2px">Take-home salary · ${cut >= 0.005 ? peso(cut) + " deducted" : "no deductions this cut-off"}</div>
    <div class="stats" style="margin-top:14px">
      <div class="stat"><b>${peso(s.expected)}</b><span>Gross expected</span></div>
      <div class="stat"><b>${peso(s.daily)}</b><span>Daily rate</span></div>
    </div>
  </div>

  <div class="card">
    <div class="addbar">
      <h2 style="margin:0">Work breakdown</h2>
      <button class="btn" data-a="sal-edit-hours" style="padding:7px 14px; font-size:13px">Edit days &amp; hours</button>
      <button class="btn ghost" data-a="sal-plan" style="padding:7px 14px; font-size:13px">Plan days</button>
    </div>
    <div class="scroll" style="margin-top:10px">
      <table class="table-responsive">
        <tr><th style="text-align:left">Type</th><th>Count</th><th>Pay</th><th style="text-align:right">Rate</th></tr>
        ${s.workItems.map((i) => `
          <tr>
            <td style="text-align:left; font-weight:600">${esc(i.type)}</td>
            <td>${i.count ? esc(i.count) + ' <span style="color:var(--mute); font-size:12px">' + (unitOf(i.type) === "h" ? "hrs" : (i.count === 1 ? "day" : "days")) + "</span>" : "–"}</td>
            <td style="font-weight:600">${peso(i.pay)}</td>
            <td style="text-align:right; color:var(--mute)">${esc(i.pct)}</td>
          </tr>`).join("")}
      </table>
    </div>
  </div>`;
}

/* ---------- debts ---------- */
function renderDebts() {
  const d = S.debts;
  if (!d || d.error) return errCard(d);
  const paid = d.items.reduce((a, i) => a + (i.paid ? i.amount : 0), 0);
  const pct = d.total ? Math.round((paid / d.total) * 100) : 0;
  return `
  <div class="card hero">
    <div class="tk-hd" style="margin-bottom:12px;">
      <h2 style="margin:0; font-size:20px;">Payday ${esc(niceDate(niceIso(d.date)))}</h2>
      <button class="btn ghost tk-mini" data-a="debt-head">Edit</button>
    </div>
    <div class="stats" style="margin-top:0;">
      <div class="stat"><span>Salary</span><b>${peso(d.salary)}</b></div>
      <div class="stat"><span>Debts</span><b>${peso(d.total)}</b></div>
      <div class="stat"><span>For me</span><b>${peso(d.forMe)}</b></div>
      <div class="stat"><span>Paid so far</span><b>${peso(paid)}</b></div>
    </div>
    <div class="meter"><i style="width:${pct}%"></i></div>
    <div class="sub" style="margin-top:6px; font-size:12.5px;">${pct}% of this period’s debts paid</div>
  </div>

  <div class="card">
    <div class="addbar"><h2 style="margin:0">To pay</h2><button class="btn" data-a="debt-add">Add debt</button></div>
    ${d.items.length ? d.items.map((i) => `
      <div class="row ${i.paid ? "done" : ""}">
        <button class="chk ${i.paid ? "on" : ""}" data-a="debt-toggle" data-row="${i.row}" aria-label="Mark ${esc(i.desc)} as ${i.paid ? "unpaid" : "paid"}">${i.paid ? "✓" : ""}</button>
        <div class="body"><div class="t">${esc(i.desc)}</div></div>
        <div class="amt">${peso(i.amount)}</div>
        <button class="edit" data-a="debt-edit" data-row="${i.row}" aria-label="Edit ${esc(i.desc)}">✎</button>
      </div>`).join("") : '<div class="empty">No debts listed. Add one to get started.</div>'}
  </div>`;
}

/* ---------- budget ---------- */
const usedOf = (b) => (b && b.used) || { total: 0, items: [], entries: [] };
const noFn = (e) => /Unknown function/i.test(errMsg(e, "")); // the Apps Script hasn't been updated yet

// Expense names typed on this device: shown only when the Apps Script doesn't store names itself
const NAMES_KEY = "tracker_spend_names";
const localNames = (() => { try { return JSON.parse(ls.get(NAMES_KEY, "{}")) || {}; } catch (e) { return {}; } })();
const nameOf = (e) => e.name || localNames[e.id] || "";
function rememberName(beforeIds, name) {
  usedOf(S.budget).entries.forEach((e) => { if (e.id != null && !e.name && !beforeIds.has(String(e.id))) localNames[e.id] = name; });
  Object.keys(localNames).slice(0, -300).forEach((k) => delete localNames[k]);
  ls.set(NAMES_KEY, JSON.stringify(localNames));
}

function moneyUsedCard(b, forMe) {
  const used = usedOf(b);
  const usedPct = forMe > 0 ? Math.min(100, (used.total / forMe) * 100) : 0;
  const topItem = used.items.length ? used.items[0].amount || 1 : 1;

  const byItem = used.items.map((it) => `
    <div class="cat" style="grid-template-columns:1fr auto; padding:6px 0;">
      <span style="font-weight:600; text-transform:uppercase; letter-spacing:0.02em; font-size:13.5px;">${esc(it.desc)}</span>
      <b>${peso(it.amount)}</b>
      <div class="bar" style="grid-column:1 / 3"><i style="width:${Math.min(100, (it.amount / topItem) * 100)}%"></i></div>
    </div>`).join("");

  const recent = used.entries.slice(0, 6).map((e) => {
    const nm = nameOf(e), when = esc(e.date) + " · " + esc(e.time);
    return `
    <div class="row">
      <div class="body">${nm
        ? `<div class="t" style="font-size:14px;">${esc(nm)}</div><div class="s"><span style="text-transform:uppercase;">${esc(e.desc)}</span> · ${when}</div>`
        : `<div class="t" style="font-size:14px; text-transform:uppercase;">${esc(e.desc)}</div><div class="s">${when}</div>`}
      </div>
      <div class="amt">${peso(e.amount)}</div>
      <button class="btn ghost tk-ux" data-a="bud-undo" data-id="${esc(e.id)}" aria-label="Undo ${esc(nm || e.desc)} ${peso(e.amount)}">Undo</button>
    </div>`;
  }).join("");

  return `
  <div class="card">
    <div class="tk-hd tk-base"><h2 style="margin:0">Money used</h2><span class="tk-tag">This pay period</span></div>
    <div class="tk-sum">${peso(used.total)}</div>
    <div class="tk-note">${forMe > 0 ? usedPct.toFixed(1) + "% of what’s for me" : "spent so far"}</div>
    <div class="meter"><i style="width:${usedPct}%"></i></div>
    ${used.total > 0
      ? `<div style="margin-top:10px;">${byItem}</div><div class="tk-lbl">Recent spends</div>${recent}`
      : `<div class="empty" style="padding:16px 0 4px; font-size:13.5px;">Nothing spent yet this pay period. Tap LOG on an item and enter what you spent.</div>`}
  </div>`;
}

function renderBudget() {
  const b = S.budget;
  if (!b || b.error) return errCard(b);
  const forMe = b.forMe || 0, items = b.items || [], used = usedOf(b);
  const totalAssigned = items.reduce((sum, it) => sum + (it.done ? 0 : it.amount || 0), 0) + (used.total || 0);
  const left = forMe - totalAssigned;
  const pctOf = (n) => (forMe > 0 ? ((n / forMe) * 100).toFixed(1) : "0.0");
  const assignedPct = forMe > 0 ? Math.min(100, Math.max(0, (totalAssigned / forMe) * 100)) : 0;
  const dateLabel = b.date ? niceDate(niceIso(b.date)) || b.date : "–";
  const acts = b.history || []; // the last 3 edits, shared by all devices

  const itemRow = (it) => `
    <div class="tk-bi${it.done ? " tk-done" : ""}">
      <button class="tk-chk" data-a="bud-toggle" data-row="${it.row}" aria-label="Mark ${esc(it.desc)} as ${it.done ? "not done" : "done"}">${it.done ? "✓" : ""}</button>
      <div class="tk-main">
        <div class="tk-name">${esc(it.desc)}</div>
        <div class="tk-pct">${pctOf(it.amount)}% of what’s for me</div>
      </div>
      <div class="tk-right">
        <b class="tk-amt">${peso(it.amount)}</b>
        <div class="tk-btns">
          ${it.done ? "" : `<button class="tk-log" data-a="bud-log" data-row="${it.row}">LOG</button>`}
          <button class="tk-edit" data-a="bud-edit" data-row="${it.row}" aria-label="Edit ${esc(it.desc)}">✎</button>
        </div>
      </div>
    </div>`;

  return `
  <div class="card hero">
    <div class="tk-hd" style="margin-bottom:12px;">
      <h2 style="margin:0; font-size:20px;">Budget for ${esc(dateLabel)}</h2>
      <button class="btn ghost tk-mini" data-a="bud-head">Edit</button>
    </div>
    <div class="stats" style="margin-top:0;">
      <div class="stat"><span>For me</span><b>${peso(forMe)}</b></div>
      <div class="stat"><span>Left to assign</span><b>${peso(left)}</b></div>
    </div>
    <div class="meter"><i style="width:${assignedPct}%"></i></div>
    <div class="sub" style="font-size:12.5px; margin-top:6px;">${peso(totalAssigned)} assigned · ${pctOf(left)}% unassigned</div>
  </div>

  ${moneyUsedCard(b, forMe)}

  <div class="card">
    <div class="addbar tk-hd" style="margin-bottom:12px;">
      <h2 style="margin:0;">Plan</h2>
      <div class="tk-r" style="flex-wrap:wrap; justify-content:flex-end;">
        <button class="btn ghost" data-a="bud-defaults" style="padding:8px 14px;">Add default budgets</button>
        <button class="btn ghost" data-a="bud-reset" style="padding:8px 14px;" ${items.length || used.entries.length ? "" : "disabled"}>Reset</button>
        <button class="btn" data-a="bud-add" style="padding:8px 16px;">Add item</button>
      </div>
    </div>
    <div style="display:flex; flex-direction:column; gap:8px;">${items.map(itemRow).join("")}</div>
  </div>

  <div class="card">
    <div class="tk-hd" style="margin-bottom:10px;">
      <h2 style="margin:0; font-size:16px;">Recent Activity</h2>
      <div class="tk-r"><span class="tk-tag">Last 3 edits</span><button class="btn ghost tk-mini" data-a="bud-history">History</button></div>
    </div>
    ${acts.length
      ? `<div style="display:flex; flex-direction:column; gap:8px;">${acts.map((h) => `<div class="tk-act"><span>${esc(h.msg)}</span><span>${esc(h.date)} · ${esc(h.time)}</span></div>`).join("")}</div>`
      : `<div class="empty" style="padding:16px 0; font-size:13.5px;">No recent edits yet. Logs will appear here.</div>`}
  </div>`;
}

/* ---------- budget history (all changes, grouped per budget item) ---------- */
const SPENT = { spend: 1, paid: 1, undo: -1, unpaid: -1, clear: -1 };   // effect on "spent"
const SIGN = { spend: "−", paid: "−", undo: "+", unpaid: "+", topup: "+" };

// Apps Script without the log: rebuild what we can from what getAll sends (this period's spends + the last 3 edits)
function historyFallback() {
  const b = S.budget || {};
  const spends = usedOf(b).entries.map((e) => ({ item: e.desc, action: e.auto ? "paid" : "spend", amount: e.amount, msg: e.auto ? "Marked paid" : nameOf(e) || "Spent", date: e.date, time: e.time }));
  const descs = (b.items || []).map((i) => String(i.desc || "")).filter(Boolean).sort((x, y) => y.length - x.length);
  const edits = (b.history || []).map((h) => ({ item: descs.find((d) => String(h.msg).toUpperCase().includes(d.toUpperCase())) || "Other", msg: h.msg, date: h.date, time: h.time }));
  return spends.concat(edits);
}

function groupHistory(list) {
  const map = new Map();
  list.forEach((h, i) => {
    const name = String(h.item || "").trim() || "Other", k = name.toUpperCase();
    if (!map.has(k)) map.set(k, { name, rows: [], last: 0, spent: 0 });
    const g = map.get(k), t = h.ts ? Date.parse(h.ts) || 0 : 0;
    g.rows.push({ h, t, i });
    g.last = Math.max(g.last, t);
    g.spent += (SPENT[h.action] || 0) * (Number(h.amount) || 0);
  });
  const groups = [...map.values()];
  groups.forEach((g) => g.rows.sort((a, b) => b.t - a.t || a.i - b.i));
  return groups.sort((a, b) => b.last - a.last);
}

function drawHistory(list, note) {
  const groups = groupHistory(list);
  const row = ({ h }) => {
    const sign = SIGN[h.action];
    return `<div class="tk-hrow"><div>${esc(h.msg || h.action || "Change")}<small>${esc([h.date, h.time].filter(Boolean).join(" · "))}</small></div>${
      sign && h.amount !== "" && h.amount != null ? `<div class="tk-hamt ${sign === "−" ? "minus" : "plus"}">${sign}${peso(h.amount)}</div>` : ""}</div>`;
  };
  $("#modal .tk-hbody").innerHTML = (note ? `<p class="tk-hnote">${esc(note)}</p>` : "") +
    (groups.length
      ? `<p class="tk-hnote">${plural(list.length, "change")} · ${plural(groups.length, "item")}</p><div class="tk-hlist">${groups.map((g, i) => `
          <details class="tk-hg"${i === 0 ? " open" : ""}>
            <summary><b>${esc(g.name)}</b><span>${plural(g.rows.length, "change")}${g.spent > 0.004 ? " · " + peso(g.spent) + " spent" : ""}</span></summary>
            ${g.rows.map(row).join("")}
          </details>`).join("")}</div>`
      : '<div class="empty">No budget changes yet.</div>');
}

async function openHistory() {
  sheet("Budget history", '<div class="tk-hbody"><div class="empty">Loading…</div></div>', '<button class="btn" id="m_close">Close</button>', "tk-hs");
  $("#m_close").onclick = closeModal;
  let list, note = "";
  try {
    const r = await run("getBudgetLog");
    list = r.entries;
    if (r.truncated) note = "Showing the newest " + list.length + " of " + r.total + " changes.";
  } catch (e) {
    if (locked) { closeModal(); render(); return; }
    list = historyFallback();
    note = noFn(e) ? "Update the Apps Script to keep every change. For now this shows this pay period’s spends and the latest edits."
      : "Couldn’t load the full log (" + errMsg(e, "") + "). Showing what the sheet sends today.";
  }
  if ($("#modal .tk-hs")) drawHistory(list, note);
}

// Reset the plan. The Apps Script does it in one call from its own copy of the plan; older versions are driven from here.
async function resetPlan(clearSpends) {
  try { S.budget = await run("resetBudget", clearSpends); return; }
  catch (e) { if (!noFn(e)) throw e; }
  let n = 0;
  const step = () => { if (++n > 500) throw new Error("Reset stopped early. Refresh and check the plan."); toast("Resetting… " + n); };
    for (let e; clearSpends && (e = usedOf(S.budget).entries[0]); ) {
    step();
    S.budget = await run("undoBudgetSpend", e.id);
    const nx = usedOf(S.budget).entries[0];
    if (nx && nx.id === e.id) throw new Error("Couldn’t clear a spend. Refresh and try again.");
  }
  for (let it; (it = (S.budget.items || []).reduce((a, x) => (!a || x.row > a.row ? x : a), null)); ) {
    step();
    S.budget = await run("deleteBudget", it.row);
    const still = byRow(S.budget.items, it.row);
    if (still && still.desc === it.desc) throw new Error("Couldn’t remove " + it.desc + ". Refresh and try again.");
  }
}
/* ---------- default budgets ---------- */
// Adds the four standard items. Items already in the plan (same name, any capitalization) are left exactly as they are.
const DEFAULT_BUDGETS = [["TRANSPORTATION", 1000], ["FOOD", 2000], ["DATE", 2500], ["ALLOWANCE", 3000]];
const missingDefaults = () => {
  const have = new Set((S.budget.items || []).map((it) => String(it.desc).trim().toUpperCase()));
  return DEFAULT_BUDGETS.filter(([n]) => !have.has(n));
};
function addDefaultBudgets() {
  const items = S.budget.items || [], todo = missingDefaults();
  if (!todo.length) return toast("All four default budgets are already in the plan.");
  if (items.length + todo.length > 29) return toast("The plan only has room for 29 items, so the defaults can’t be added. Remove some items first.");
  const list = (arr) => arr.map(([n, a]) => n + " " + peso(a)).join(", ");
  const kept = DEFAULT_BUDGETS.filter((d) => !todo.includes(d)).map(([n]) => {
    const it = items.find((x) => String(x.desc).trim().toUpperCase() === n);
    return n + " (" + peso(it.amount) + ")";
  });
  openModal({
    title: "Add default budgets",
    note: "Will add: " + list(todo) + "." + (kept.length ? " Already in the plan, left as they are: " + kept.join(", ") + "." : "") + " Nothing is removed.",
    fields: [],
    ok: "Add " + plural(todo.length, "item"),
    save: async () => {
      const added = [];
      try {
        for (const [n, a] of missingDefaults()) { // checked again here, so a second try never adds a duplicate
          S.budget = await run("saveBudget", null, n, a, "Added default budget " + n + " (" + peso(a) + ")");
          added.push(n);
        }
      } catch (e) {
        render();
        throw new Error((added.length ? "Added " + added.join(", ") + " but then stopped: " : "") + errMsg(e, "Couldn’t add the default budgets.") + " Close this and tap the button again to add the rest.");
      }
      toast(added.length ? "Added " + plural(added.length, "default budget") + "." : "Nothing to add.");
    }
  });
}
/* ---------- savings ---------- */
function repayCard(r) {
  if (!r) return '<div class="card"><h2>For repayment</h2><div class="empty" style="padding:12px 0">Repay tracker isn’t connected yet.</div></div>';
  const hist = (r.history || []).map((h) => {
    const sub = h.type === "sub";
    return `
    <div class="row">
      <div class="body">
        <div class="t" style="font-size:14px">${sub ? "Subtracted" : "Added"}${h.note ? " · " + esc(h.note) : ""}</div>
        <div class="s">${esc(h.date)} · ${esc(h.time)}</div>
      </div>
      <div class="amt ${sub ? "minus" : "plus"}">${sub ? "−" : "+"}${peso(h.amount)}</div>
    </div>`;
  }).join("");
  return `
  <div class="card">
    <div class="tk-hd tk-base"><h2 style="margin:0">To repay</h2><span class="tk-tag">This month</span></div>
    <div class="tk-sum">${peso(r.month)}</div>
    <div class="tk-note">${peso(r.total)} all-time</div>
    <div class="actions">
      <button class="btn" data-a="rep-add">Add</button>
      <button class="btn ghost" data-a="rep-sub">Subtract</button>
    </div>
    <div class="tk-lbl" style="margin-top:14px;">Last 3 changes</div>
    ${hist || '<div class="empty" style="padding:14px 0 4px; font-size:13.5px;">Nothing logged yet.</div>'}
  </div>`;
}

function renderSavings() {
  const s = S.savings;
  if (!s || s.error) return errCard(s);
  return `
  <div class="card hero">
    <div class="sub">Total savings</div>
    <div class="big">${peso(s.total)}</div>
    <div class="sub">${s.items.length} entries</div>
  </div>
  ${repayCard(S.repay)}
  <div class="card">
    <div class="addbar"><h2 style="margin:0">Entries</h2><button class="btn" data-a="sav-add">Add savings</button></div>
    ${s.items.length ? s.items.map((i) => `
      <div class="row">
        <div class="body"><div class="t">${esc(i.desc)}</div></div>
        <div class="amt">${peso(i.amount)}</div>
        <button class="edit" data-a="sav-edit" data-row="${i.row}" aria-label="Edit ${esc(i.desc)}">✎</button>
      </div>`).join("") : '<div class="empty">No savings logged yet.</div>'}
  </div>`;
}

/* ---------- to-do ---------- */
const todoCats = () => [...new Set(S.todos.items.map((i) => i.category).filter(Boolean))];
function renderTodo() {
  const t = S.todos;
  if (!t || t.error) return errCard(t);
  const cats = ["ALL"].concat(todoCats().sort());
  const open = [], doneItems = [];
  t.items.forEach((i) => (i.done ? doneItems : open).push(i));
  const pick = (list) => (cat === "ALL" ? list : list.filter((i) => i.category === cat));
  const card = (i) => `
    <div class="row ${i.done ? "done" : ""}">
      <button class="chk ${i.done ? "on" : ""}" data-a="todo-toggle" data-row="${i.row}" aria-label="Mark ${esc(i.title)} as ${i.done ? "not done" : "done"}">${i.done ? "✓" : ""}</button>
      <div class="body">
        <div class="t">${esc(i.title)}</div>
        <div class="s">${[i.where, i.what].filter(Boolean).map(esc).join(" · ")}</div>
        <div style="margin-top:4px">${i.category ? `<span class="pill">${esc(i.category.toLowerCase())}</span> ` : ""}${i.when ? `<span class="s">${esc(i.when)}</span>` : ""}</div>
      </div>
      <button class="edit" data-a="todo-edit" data-row="${i.row}" aria-label="Edit ${esc(i.title)}">✎</button>
    </div>`;
  const shown = pick(open).concat(showDone ? pick(doneItems) : []);
  return `
  <div class="card">
    <div class="addbar"><h2 style="margin:0">To-do · ${open.length} open</h2><button class="btn" data-a="todo-add">Add to-do</button></div>
    <div class="chips" style="margin-top:10px">
      ${cats.map((c) => `<button class="chip ${c === cat ? "on" : ""}" data-a="todo-cat" data-v="${esc(c)}">${c === "ALL" ? "All" : esc(c.toLowerCase())}</button>`).join("")}
      <button class="chip ${showDone ? "on" : ""}" data-a="todo-showdone">${showDone ? "Hide" : "Show"} done (${doneItems.length})</button>
    </div>
    ${shown.length ? shown.map(card).join("") : '<div class="empty">Nothing here. Add something to look forward to.</div>'}
  </div>`;
}

/* ---------- modal ---------- */
function closeModal() { const m = $("#modal"); m.classList.remove("open"); m.innerHTML = ""; m.onclick = m.onchange = null; cal = null; }
function sheet(title, body, actions, cls) {
  const m = $("#modal");
  m.innerHTML = `<div class="sheet${cls ? " " + cls : ""}" role="dialog" aria-modal="true" aria-label="${esc(title)}"><h3>${esc(title)}</h3>${body}<div class="actions">${actions}</div></div>`;
  m.classList.add("open");
  m.onchange = null;
  m.onclick = (e) => { if (e.target === m) closeModal(); };
  return m;
}
const fieldHtml = (f) => f.type === "checkbox"
  ? `<label class="tk-chkbox"><input id="f_${f.k}" type="checkbox"${f.value ? " checked" : ""}>${esc(f.label)}</label>`
  : `<label>${esc(f.label)}<input id="f_${f.k}" type="${f.type || "text"}" value="${esc(f.value == null ? "" : f.value)}" placeholder="${esc(f.ph || "")}"${
      f.type === "number" ? ' step="0.01" inputmode="decimal"' : ""}${f.list ? ` list="dl_${f.k}"` : ""}${f.max ? ` maxlength="${f.max}"` : ""} autocomplete="off"></label>` +
    (f.list ? `<datalist id="dl_${f.k}">${f.list.map((o) => `<option value="${esc(o)}">`).join("")}</datalist>` : "");

// cfg: { title, fields, save(vals), del?, note?, ok?, okClass? }
function openModal(cfg) {
  const m = sheet(cfg.title,
    (cfg.note ? `<p class="tk-text">${esc(cfg.note)}</p>` : "") + cfg.fields.map(fieldHtml).join(""),
    (cfg.del ? '<button class="btn danger" id="m_del">Delete</button>' : "") +
    `<button class="btn ghost" id="m_cancel">Cancel</button><button class="${cfg.okClass || "btn"}" id="m_save">${esc(cfg.ok || "Save")}</button>`);
  const input = (f) => $("#f_" + f.k);
  const busy = async (fn) => {
    const btns = m.querySelectorAll("button"); btns.forEach((b) => (b.disabled = true));
    try { await fn(); closeModal(); render(); }
    catch (e) {
      if (locked) { closeModal(); render(); return; }
      toast(errMsg(e, "Couldn’t save. Try again."));
      btns.forEach((b) => (b.disabled = false));
    }
  };
  $("#m_cancel").onclick = closeModal;
  $("#m_save").onclick = () => {
    const vals = {};
    for (const f of cfg.fields) {
      vals[f.k] = f.type === "checkbox" ? input(f).checked : input(f).value.trim();
      if (f.req && !vals[f.k]) { toast("Add a " + f.label.toLowerCase() + " first."); input(f).focus(); return; }
    }
    busy(() => cfg.save(vals));
  };
  if (cfg.del) $("#m_del").onclick = () => busy(cfg.del);
  const first = m.querySelector("input"); if (first && first.type !== "checkbox" && !first.value) first.focus();
}

/* ---------- actions ---------- */
// Tick a box right away, then save; any failure reloads from the sheet
async function flip(key, flag, row, save) {
  const it = byRow(S[key].items, row);
  if (!it) return;
  it[flag] = !it[flag]; render();
  await save(it, it[flag]); render();
}
const SAL_LABELS = {
  BASIC: "Basic (days worked, holidays included)", EVENING: "Evening (days)", RH: "Regular Holiday, RH (days)",
  UH: "US Holiday, UH (days)", SH: "Special Holiday, SH (days)", OT: "Overtime, OT (hours)",
  "OT/RH": "Overtime on Regular Holiday, OT/RH (hours)", "E/RH": "Evening on Regular Holiday, E/RH (days)", "E/UH": "Evening on US Holiday, E/UH (days)"
};
const amtField = (value, ph) => ({ k: "amt", label: "Amount (₱)", type: "number", value, req: true, ph });

const ACTIONS = {
  "signout": () => { lockOut(""); render(); },

  /* salary */
  "sal-plan": () => openCalendar(),
  "sal-edit-dates": () => openModal({
    title: "Edit Coverage Dates",
    fields: [{ k: "start", label: "Start Date", type: "date", value: S.salary.startIso || niceIso(S.salary.start), req: true },
             { k: "end", label: "End Date", type: "date", value: S.salary.endIso || niceIso(S.salary.end), req: true }],
    save: async (v) => { S.salary = await run("saveSalaryDates", v.start, v.end); }
  }),
  "sal-edit-hours": () => {
    const countOf = (t) => { const i = S.salary.workItems.find((x) => x.type === t); return i ? i.count : ""; };
    openModal({
      title: "Update days & hours",
      fields: CAL_TYPES.map((t, i) => ({ k: "h" + i, label: SAL_LABELS[t], type: "number", value: countOf(t) })),
      save: async (v) => { S.salary = await run("saveSalaryHours", CAL_TYPES.map((t, i) => ({ t, v: v["h" + i] }))); }
    });
  },

  /* debts */
  "debt-toggle": (el, row) => flip("debts", "paid", row, async (it, v) => { S.debts = await run("setDebtPaid", row, v); }),
  "debt-add": (el, row) => {
    const it = row ? byRow(S.debts.items, row) : null;
    openModal({
      title: it ? "Edit debt" : "Add debt",
      fields: [{ k: "desc", label: "Name", value: it ? it.desc : "", req: true, ph: "e.g. Electric" }, amtField(it ? it.amount : "")],
      save: async (v) => { S.debts = await run("saveDebt", row || null, v.desc, v.amt); },
      del: it ? async () => { S.debts = await run("deleteDebt", row); } : null
    });
  },
  "debt-head": () => openModal({
    title: "Payday details",
    fields: [{ k: "date", label: "Pay date", type: "date", value: niceIso(S.debts.date) },
             { k: "sal", label: "Salary (₱)", type: "number", value: S.debts.salary, req: true }],
    save: async (v) => { S.debts = await run("saveDebtHeader", v.date, v.sal); }
  }),

  /* budget */
  "bud-toggle": (el, row) => flip("budget", "done", row, async (it, v) => { S.budget = await run("setBudgetDone", row, v); }),
  "bud-log": (el, row) => {
    const it = byRow(S.budget.items, row);
    if (!it) return;
    openModal({
      title: "Track " + it.desc,
      fields: [
        { k: "name", label: "Expense name", ph: "e.g. Jollibee lunch", max: 80 },
        { k: "spent", label: "Amount spent (subtracts from this item, counts as money used)", type: "number", ph: "e.g. 200" }
      ],
      // The server applies the spend to the sheet's current amount and stores the name with it.
      // An Apps Script that hasn't been updated ignores the 4th argument; the name is then kept on this device.
      save: async (v) => {
        const amt = Number(v.spent);
        if (!(amt > 0)) { $("#f_spent").focus(); throw new Error("Enter the amount you spent."); }
        const before = new Set(usedOf(S.budget).entries.map((e) => String(e.id)));
        S.budget = await run("logBudget", row, amt, 0, v.name);
        if (v.name) rememberName(before, v.name);
      }
    });
  },
  "bud-undo": async (el) => {
    if (!confirm("Undo this spend? It comes off Money used and goes back into the item.")) return;
    S.budget = await run("undoBudgetSpend", el.dataset.id); render();
  },
  "bud-add": (el, row) => {
    const it = row ? byRow(S.budget.items, row) : null;
    openModal({
      title: it ? "Edit budget item" : "Add budget item",
      fields: [{ k: "desc", label: "Name", value: it ? it.desc : "", req: true, ph: "e.g. Food" }, amtField(it ? it.amount : "", "e.g. 1500")],
      save: async (v) => { S.budget = await run("saveBudget", row || null, v.desc, v.amt); },
      del: it ? async () => { S.budget = await run("deleteBudget", row); } : null
    });
  },
  "bud-head": () => openModal({
    title: "Budget details",
    fields: [{ k: "date", label: "Pay date", type: "date", value: niceIso(S.budget.date) },
             { k: "me", label: "For me (₱)", type: "number", value: S.budget.forMe, req: true }],
    save: async (v) => { S.budget = await run("saveBudgetHeader", v.date, v.me); }
  }),
  "bud-history": () => openHistory(),
  "bud-defaults": () => addDefaultBudgets(),
  "bud-reset": () => {
    const items = S.budget.items || [], used = usedOf(S.budget);
    if (!items.length && !used.entries.length) return toast("The plan is already empty.");
    openModal({
      title: "Reset budget plan",
      note: "Removes all " + plural(items.length, "plan item") + " so you can start fresh. For me, the pay date and the history stay.",
      fields: used.entries.length ? [{ k: "spends", type: "checkbox", label: "Also clear this pay period’s spends (" + peso(used.total) + " in Money used)" }] : [],
      ok: "Reset plan", okClass: "btn danger",
      save: async (v) => { await resetPlan(!!v.spends); toast("Budget plan reset."); }
    });
  },

  /* savings */
  "sav-add": (el, row) => {
    const it = row ? byRow(S.savings.items, row) : null;
        openModal({
          title: it ? "Edit savings" : "Add savings",
      fields: [{ k: "desc", label: "Description", value: it ? it.desc : "", req: true, ph: "e.g. 1st cut off of Nov" }, amtField(it ? it.amount : "")],
      // Sends the name you tapped so the server can refuse if that row changed on another device
      save: async (v) => { S.savings = await run("saveSaving", row || null, v.desc, v.amt, it ? it.desc : null); },
      del: it ? async () => { S.savings = await run("deleteSaving", row, it.desc); } : null
    });
  },

  /* repay */
  "rep-add": (el) => {
    const sub = el.dataset.a === "rep-sub";
    openModal({
      title: sub ? "Subtract from repay total" : "Add to repay total",
      fields: [amtField("", "e.g. 500"), { k: "note", label: "Note (optional)", ph: sub ? "e.g. Repaid early" : "e.g. 1st cut off" }],
      save: async (v) => {
        if (!(Number(v.amt) > 0)) throw new Error("Enter an amount above 0.");
        S.repay = await run("logRepay", v.amt, sub ? "sub" : "add", v.note);
      }
    });
  },

  /* to-do */
  "todo-toggle": (el, row) => flip("todos", "done", row, async (it, v) => { S.todos = await run("setTodoDone", row, v); }),
  "todo-cat": (el) => { cat = el.dataset.v; render(); },
  "todo-showdone": () => { showDone = !showDone; render(); },
  "todo-add": (el, row) => {
    const it = row ? byRow(S.todos.items, row) : null;
    openModal({
      title: it ? "Edit to-do" : "Add to-do",
      fields: [{ k: "title", label: "Title", value: it ? it.title : "", req: true },
               { k: "where", label: "Where", value: it ? it.where : "" },
               { k: "what", label: "What", value: it ? it.what : "" },
               { k: "when", label: "When", type: "date", value: it ? it.whenIso : "" },
               { k: "category", label: "Category", value: it ? it.category : (cat !== "ALL" ? cat : ""), list: todoCats() }],
      save: async (v) => { S.todos = await run("saveTodo", row || null, { title: v.title, where: v.where, what: v.what, whenIso: v.when, category: v.category }); },
      del: it ? async () => { S.todos = await run("deleteTodo", row); } : null
    });
  }
};
// Edit buttons share the add forms
Object.assign(ACTIONS, { "debt-edit": ACTIONS["debt-add"], "bud-edit": ACTIONS["bud-add"], "sav-edit": ACTIONS["sav-add"], "rep-sub": ACTIONS["rep-add"], "todo-edit": ACTIONS["todo-add"] });

$("#app").addEventListener("click", async (e) => {
  const el = e.target.closest("[data-a]");
  const fn = el && ACTIONS[el.dataset.a];
  if (!fn) return;
  try { await fn(el, Number(el.dataset.row) || 0); }
  catch (err) {
    if (!locked) toast(errMsg(err, "That didn’t save. Refresh and try again."));
    load();
  }
});

/* ---------- holidays + cut-off calendar ---------- */
const H = (t, n) => [t, n];
const PH = {
  // 2026 (Proclamation 1006)
  "2026-01-01": H("RH","New Year's Day"), "2026-04-02": H("RH","Maundy Thursday"), "2026-04-03": H("RH","Good Friday"),
  "2026-04-09": H("RH","Araw ng Kagitingan"), "2026-05-01": H("RH","Labor Day"), "2026-06-12": H("RH","Independence Day"),
  "2026-08-31": H("RH","National Heroes Day"), "2026-11-30": H("RH","Bonifacio Day"), "2026-12-25": H("RH","Christmas Day"),
  "2026-12-30": H("RH","Rizal Day"),
  "2026-02-17": H("SH","Chinese New Year"), "2026-04-04": H("SH","Black Saturday"), "2026-08-21": H("SH","Ninoy Aquino Day"),
  "2026-11-01": H("SH","All Saints' Day"), "2026-11-02": H("SH","All Souls' Day"), "2026-12-08": H("SH","Immaculate Conception"),
  "2026-12-24": H("SH","Christmas Eve"), "2026-12-31": H("SH","Last Day of the Year"),
  // 2027 (Proclamation 1427)
  "2027-01-01": H("RH","New Year's Day"), "2027-03-25": H("RH","Maundy Thursday"), "2027-03-26": H("RH","Good Friday"),
  "2027-04-09": H("RH","Araw ng Kagitingan"), "2027-05-01": H("RH","Labor Day"), "2027-06-12": H("RH","Independence Day"),
  "2027-08-30": H("RH","National Heroes Day"), "2027-11-30": H("RH","Bonifacio Day"), "2027-12-25": H("RH","Christmas Day"),
  "2027-12-30": H("RH","Rizal Day"),
  "2027-02-06": H("SH","Chinese New Year"), "2027-03-27": H("SH","Black Saturday"), "2027-08-21": H("SH","Ninoy Aquino Day"),
  "2027-11-01": H("SH","All Saints' Day"), "2027-11-02": H("SH","All Souls' Day"), "2027-12-08": H("SH","Immaculate Conception"),
  "2027-12-24": H("SH","Christmas Eve"), "2027-12-31": H("SH","Last Day of the Year")
};
// Add anything announced later, e.g. "2027-03-10": ["RH", "Eid'l Fitr"]. These win over everything else.
const EXTRA = {};

const nthDow = (y, m, dow, n) => {
  if (n > 0) return 1 + ((dow - new Date(y, m, 1).getDay() + 7) % 7) + (n - 1) * 7;
  const l = new Date(y, m + 1, 0); return l.getDate() - ((l.getDay() - dow + 7) % 7);
};
const usCache = {};
function usYear(y) {
  if (usCache[y]) return usCache[y];
  const f = (m, d) => y + "-" + p2(m + 1) + "-" + p2(d);
  // Delete any line your company doesn't pay as a US holiday
  return (usCache[y] = {
    [f(0, 1)]: "New Year's Day (US)", [f(0, nthDow(y, 0, 1, 3))]: "MLK Day", [f(1, nthDow(y, 1, 1, 3))]: "Presidents' Day",
    [f(4, nthDow(y, 4, 1, -1))]: "Memorial Day", [f(5, 19)]: "Juneteenth", [f(6, 4)]: "Independence Day (US)",
    [f(8, nthDow(y, 8, 1, 1))]: "Labor Day (US)", [f(9, nthDow(y, 9, 1, 2))]: "Columbus Day", [f(10, 11)]: "Veterans Day",
    [f(10, nthDow(y, 10, 4, 4))]: "Thanksgiving", [f(11, 25)]: "Christmas (US)"
  });
}
function holidayOf(iso) {
  if (EXTRA[iso]) return EXTRA[iso];
  if (PH[iso] && PH[iso][0] === "RH") return PH[iso];
  const us = usYear(Number(iso.slice(0, 4)))[iso];
  if (us) return ["UH", us];
  return PH[iso] || null;
}

const SHIFT_KEY = "tracker_shift";
const getShift = () => {
  const d = { start: "10:00", end: "18:00", brk: 0 };
  try { return Object.assign(d, JSON.parse(localStorage.getItem(SHIFT_KEY) || "{}")); } catch (e) { return d; }
};

// Only these rows are counted in hours; every other row is counted in days
const HOUR_TYPES = new Set(["OT", "OT/RH"]);
const unitOf = (type) => (HOUR_TYPES.has(String(type).toUpperCase()) ? "h" : "d");

// What one worked day adds to each of the sheet's rows.
// BASIC, EVENING, RH, UH, SH, E/RH, E/UH are days (8 hours = 1 day; a shorter shift counts as part of a day).
// OT and OT/RH are hours past 8.
// Holiday rows are premiums on top of a normal day (RH 100%, UH 50%, SH 30%),
// so a worked holiday counts as 1 BASIC day plus 1 day in its holiday row.
function dayCounts(shift, type) {
  const tm = (t) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
  const s = tm(shift.start); let e = tm(shift.end); if (e <= s) e += 1440;
  const total = Math.max(0, (e - s) / 60 - (Number(shift.brk) || 0));
  let night = 0;
  [[0, 360], [1320, 1800], [2760, 3240]].forEach(([a, b]) => { night += Math.max(0, Math.min(e, b) - Math.max(s, a)); });
  night = Math.min(night / 60, total);

  const day = Math.min(total, 8) / 8;        // share of a full day worked
  const eve = Math.min(night, 8) / 8;        // share of a full day in night-differential hours
  const ot = Math.max(0, total - 8);         // overtime hours

  const o = {};
  const add = (k, v) => { if (v) o[k] = (o[k] || 0) + v; };
  add("BASIC", day);
  if (type === "RH") { add("RH", day); add("E/RH", eve); add("OT/RH", ot); }
  else if (type === "UH") { add("UH", day); add("E/UH", eve); add("OT", ot); }
  else if (type === "SH") { add("SH", day); add("EVENING", eve); add("OT", ot); }
  else { add("EVENING", eve); add("OT", ot); }
  return o;
}

let cal = null;
const CAL_TYPES = ["BASIC", "EVENING", "RH", "UH", "SH", "OT", "OT/RH", "E/RH", "E/UH"];

function calTotals() {
  const t = {}; CAL_TYPES.forEach((k) => (t[k] = 0));
  if (!cal.start || !cal.end) return t;
  for (let d = parseLocal(cal.start), end = parseLocal(cal.end); d <= end; d.setDate(d.getDate() + 1)) {
    const iso = isoOf(d);
    if (cal.off.has(iso)) continue;
    const h = holidayOf(iso);
    const o = dayCounts(cal.shift, h ? h[0] : null);
    for (const k in o) t[k] += o[k];
  }
  CAL_TYPES.forEach((k) => (t[k] = Math.round(t[k] * 100) / 100));
  return t;
}

function openCalendar() {
  const t = new Date();
  cal = { start: "", end: "", off: new Set(), month: new Date(t.getFullYear(), t.getMonth(), 1), shift: getShift() };
  drawCal();
}
const closeCal = closeModal;

function drawCal() {
  const m = $("#modal");
  const y = cal.month.getFullYear(), mo = cal.month.getMonth();
  const first = new Date(y, mo, 1).getDay(), days = new Date(y, mo + 1, 0).getDate();
  const step = !cal.start ? "Tap the first day of the cut-off" : !cal.end ? "Now tap the last day" : "Tap the days you're off";
  let cells = "";
  for (let i = 0; i < first; i++) cells += "<span></span>";
  for (let d = 1; d <= days; d++) {
    const iso = y + "-" + p2(mo + 1) + "-" + p2(d);
    const inRange = cal.start && (cal.end ? iso >= cal.start && iso <= cal.end : iso === cal.start);
    const edge = iso === cal.start || iso === cal.end;
    const off = cal.off.has(iso);
    const h = holidayOf(iso);
    const tag = h ? `<small>${h[0] === "UH" ? "US" : h[0]}</small>` : "";
    cells += `<button class="cal-day${inRange ? " in" : ""}${edge ? " edge" : ""}${off ? " off" : ""}${h ? " h-" + h[0] : ""}" data-d="${iso}" ${h ? `title="${esc(h[1])}"` : ""}>${d}${tag}</button>`;
  }
  const tot = calTotals();
  const sum = CAL_TYPES.filter((k) => tot[k]).map((k) => `<span class="pill">${k} ${tot[k]}${unitOf(k)}</span>`).join(" ");
  const sh = cal.shift;
  m.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="Plan cut-off">
    <h3>Plan this cut-off</h3>
    <div class="muted" style="margin-bottom:8px">${step}</div>
    <div class="cal-nav">
      <button class="btn ghost" data-c="prev" aria-label="Previous month">‹</button>
      <b>${cal.month.toLocaleDateString("en-PH", { month: "long", year: "numeric" })}</b>
      <button class="btn ghost" data-c="next" aria-label="Next month">›</button>
    </div>
    <div class="cal">${["S","M","T","W","T","F","S"].map((x) => `<em>${x}</em>`).join("")}${cells}</div>
    <div class="muted" style="font-size:12.5px;margin-top:8px">RH regular · SH special · US holiday. Crossed-out days are days off.</div>
    <div style="margin-top:12px">${cal.end ? (sum || '<span class="muted">No worked days</span>') : ""}</div>
    <div class="cal-shift">
      <label>Shift start<input type="time" data-s="start" value="${esc(sh.start)}"></label>
      <label>Shift end<input type="time" data-s="end" value="${esc(sh.end)}"></label>
      <label>Unpaid break (h)<input type="number" step="0.25" data-s="brk" value="${esc(sh.brk)}"></label>
    </div>
    <div class="actions">
      <button class="btn ghost" data-c="reset">Reset</button>
      <button class="btn ghost" data-c="close">Cancel</button>
      <button class="btn" data-c="apply" ${cal.end ? "" : "disabled"}>Apply to sheet</button>
    </div>
  </div>`;
  m.classList.add("open");
  m.onclick = async (e) => {
    if (e.target === m) return closeCal();
    const dayEl = e.target.closest("[data-d]"), c = e.target.closest("[data-c]");
    if (dayEl) {
      const iso = dayEl.dataset.d;
      if (!cal.start) cal.start = iso;
      else if (!cal.end) { if (iso < cal.start) cal.start = iso; else cal.end = iso; }
      else if (iso >= cal.start && iso <= cal.end) { cal.off.has(iso) ? cal.off.delete(iso) : cal.off.add(iso); }
      else { cal.start = iso; cal.end = ""; cal.off.clear(); } // tapping outside the range starts a new one
      drawCal();
    } else if (c) {
      const a = c.dataset.c;
      if (a === "prev") { cal.month = new Date(y, mo - 1, 1); drawCal(); }
      else if (a === "next") { cal.month = new Date(y, mo + 1, 1); drawCal(); }
      else if (a === "reset") { cal.start = ""; cal.end = ""; cal.off.clear(); drawCal(); }
      else if (a === "close") closeCal();
      else if (a === "apply") {
        m.querySelectorAll("button").forEach((b) => (b.disabled = true));
        try {
          const t = calTotals();
          S.salary = await run("saveSalaryDates", cal.start, cal.end);
          S.salary = await run("saveSalaryHours", CAL_TYPES.map((k) => ({ t: k, v: t[k] })));
          closeCal(); render();
        } catch (err) {
          if (locked) { closeCal(); render(); return; }
          toast(String((err && err.message) || "Couldn’t save. Try again."));
          drawCal();
        }
      }
    }
  };
  m.onchange = (e) => {
    const k = e.target.dataset.s; if (!k) return;
    cal.shift[k] = e.target.value;
    try { localStorage.setItem(SHIFT_KEY, JSON.stringify(cal.shift)); } catch (x) {}
    drawCal();
  };
}

load();
