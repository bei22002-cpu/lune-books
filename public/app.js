const VIEWS = ["today", "results", "statements", "proforma", "pucks", "close", "journal", "team"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DAY_LONG = {
  Sun: "Sunday",
  Mon: "Monday",
  Tue: "Tuesday",
  Wed: "Wednesday",
  Thu: "Thursday",
  Fri: "Friday",
  Sat: "Saturday",
};
const TONE = {
  "John Beimfohr": "spruce",
  "Shaylee Ahnders": "navy",
  "Trey Tucker": "gold",
  "Sam Isaksen": "clay",
  CEO: "navy",
};

const state = {
  view: "today",
  week: null,
  person: localStorage.getItem("lune-person") || "Everyone",
  statement: "income",
  trackerDate: "",
  journalQuery: "",
  journalPeriod: "latest",
  journalBadOnly: false,
  journalLimit: 150,
  forecast: storedForecast(),
};

let DATA = null;

const $ = (id) => document.getElementById(id);

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[ch]);
}

function money(value) {
  if (value == null || Number.isNaN(value)) return "—";
  const abs = Math.abs(value).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return value < 0 ? `($${abs})` : `$${abs}`;
}

function signedMoney(value) {
  if (value == null || Number.isNaN(value)) return "—";
  if (value === 0) return "$0.00";
  const abs = Math.abs(value).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return value > 0 ? `+$${abs}` : `−$${abs}`;
}

function pct(value) {
  if (value == null || Number.isNaN(value)) return "—";
  const shown = Math.abs(value * 100).toLocaleString("en-US", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  return value < 0 ? `(${shown}%)` : `${shown}%`;
}

function points(value) {
  if (value == null || Number.isNaN(value)) return "—";
  const shown = Math.abs(value * 100).toLocaleString("en-US", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  if (value > 0) return `+${shown} pts`;
  if (value < 0) return `−${shown} pts`;
  return "0.0 pts";
}

function ratio(value) {
  if (value == null || Number.isNaN(value)) return "—";
  return `${value.toFixed(2)}x`;
}

function days(value) {
  if (value == null || Number.isNaN(value)) return "—";
  return `${value.toFixed(1)} days`;
}

function count(value) {
  if (value == null || Number.isNaN(value)) return "—";
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function format(kind, value) {
  if (kind === "pct") return pct(value);
  if (kind === "ratio") return ratio(value);
  if (kind === "days") return days(value);
  return money(value);
}

function tone(value, better) {
  if (value == null || value === 0) return "flat";
  if (better === "lower") return value < 0 ? "good" : "bad";
  return value > 0 ? "good" : "bad";
}

function onTarget(kpi, value) {
  if (kpi.target == null || value == null) return null;
  if (kpi.better === "lower") return value <= kpi.target + 1e-9;
  return value >= kpi.target - 1e-9;
}

function lineAt(statement, pattern, week) {
  const line = statement.lines.find((item) => pattern.test(item.name));
  if (!line) return null;
  const value = line.byWeek[week];
  return value == null ? null : value;
}

function initials(name) {
  return name
    .split(/\s+/)
    .filter((part) => part && part !== "Unassigned")
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase() || "?";
}

function booksDay(date = new Date()) {
  const day = DAYS[date.getDay()];
  if (day === "Sat" || day === "Sun") return "Fri";
  return day;
}

function longDate(date = new Date()) {
  return date.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
}

function stamp(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function people() {
  return [...new Set(DATA.schedule.map((item) => item.owner))];
}

function trackerDates() {
  const dates = [];
  for (const row of DATA.tracker.rows) {
    if (!dates.includes(row.date)) dates.push(row.date);
  }
  return dates;
}

function zeroLines(week) {
  const revenue = lineAt(DATA.income, /^total revenue$/i, week);
  if (!revenue) return [];
  const flags = [
    [/^sales - salaries/i, "Sales labor"],
    [/^merchant fees$/i, "Merchant fees"],
    [/^income tax/i, "Income tax"],
  ];
  const items = [];
  for (const [pattern, label] of flags) {
    if (lineAt(DATA.income, pattern, week) === 0) items.push(label);
  }
  if ([1, 5, 9].includes(week) && lineAt(DATA.income, /i-?pad/i, week) === 0) {
    items.push("iPad rent, which the Friday list records in weeks 1, 5, and 9");
  }
  return items;
}

function accept(payload) {
  DATA = payload;
  if (!DATA.weeks.includes(state.week)) state.week = DATA.latestWeek;
  const dates = trackerDates();
  if (!dates.includes(state.trackerDate)) state.trackerDate = dates[dates.length - 1] || "";
  if (state.journalPeriod === "latest" || (state.journalPeriod !== "all" && !DATA.weeks.includes(Number(state.journalPeriod)))) {
    state.journalPeriod = String(DATA.latestWeek);
  }
}

function icon(name) {
  const paths = {
    today: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4"/>',
    results: '<path d="M4 19V10M10 19V5M16 19v-7M22 19H2"/>',
    statements: '<path d="M6 3h9l5 5v13H6z"/><path d="M15 3v5h5M8 13h8M8 17h6"/>',
    proforma: '<path d="M4 16l5-5 3 3 8-8"/><path d="M14 6h6v6"/>',
    pucks: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/>',
    close: '<path d="M5 12.5 9.2 17 19 7"/>',
    journal: '<path d="M8 4h11v16H8z"/><path d="M8 4H6a1 1 0 0 0-1 1v14"/><path d="M10 8h6M10 12h6M10 16h4"/>',
    team: '<path d="M8 13a3 3 0 1 0-3-3 3 3 0 0 0 3 3zM16.5 12a2.5 2.5 0 1 0-2.5-2.5 2.5 2.5 0 0 0 2.5 2.5zM3 19a5 5 0 0 1 10 0M13 19a4 4 0 0 1 7.5-2"/>',
  };
  return `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`;
}

function shell() {
  const items = [
    ["today", "Today"],
    ["results", "Results"],
    ["statements", "Statements"],
    ["proforma", "Pro forma"],
    ["pucks", "Pucks"],
    ["close", "Close"],
    ["journal", "Journal"],
    ["team", "Team"],
  ];
  const nav = items
    .map(([id, label]) => {
      const badge = id === "today" && DATA.attentionCount ? `<span class="badge">${DATA.attentionCount}</span>` : "";
      return `<button type="button" data-view="${id}" aria-current="${state.view === id ? "page" : "false"}">${icon(id)}<span>${label}</span>${badge}</button>`;
    })
    .join("");
  const source =
    DATA.host === "static"
      ? "Published copy of the dashboard"
      : DATA.source === "live"
        ? "Live from the dashboard"
        : "Last saved copy of the dashboard";
  return `
    <div class="shell">
      <aside>
        <div class="brand">
          <span class="mark">Lu</span>
          <div>
            <strong>Lune Books</strong>
            <small>Week ${DATA.latestWeek} on the sheet</small>
          </div>
        </div>
        <nav class="nav">${nav}</nav>
        <div class="side-foot">
          <button type="button" id="refresh">${DATA.host === "static" ? "Reload published copy" : "Refresh from the sheet"}</button>
          <span id="fetched">${esc(source)} · ${esc(stamp(DATA.fetchedAt))}</span>
          ${DATA.warning ? `<span class="warn">${esc(DATA.warning)}</span>` : ""}
          <a href="${esc(DATA.booksUrl)}" target="_blank" rel="noreferrer">Official Books</a>
          <a href="${esc(DATA.dashboardUrl)}" target="_blank" rel="noreferrer">Dashboard sheet</a>
        </div>
      </aside>
      <main><div class="content">${viewHtml()}</div></main>
    </div>`;
}

function viewHtml() {
  if (state.view === "results") return renderResults();
  if (state.view === "statements") return renderStatements();
  if (state.view === "proforma") return renderProforma();
  if (state.view === "pucks") return renderPucks();
  if (state.view === "close") return renderClose();
  if (state.view === "journal") return renderJournal();
  if (state.view === "team") return renderTeam();
  return renderToday();
}

function weekChips() {
  return `<div class="week-chips">${DATA.weeks
    .map(
      (week) =>
        `<button type="button" data-week="${week}" class="${week === state.week ? "on" : ""}">Week ${week}</button>`
    )
    .join("")}</div>`;
}

function deltaHtml(value, better, kind) {
  const text = kind === "pct" ? points(value) : signedMoney(value);
  return `<em class="${tone(value, better)}">${text} vs last week</em>`;
}

function renderToday() {
  const week = DATA.latestWeek;
  const prior = week - 1;
  const head = DATA.headlines;
  const open = DATA.checks.filter((check) => check.passing === false);
  const passing = DATA.checks.filter((check) => check.passing !== false);
  const day = booksDay();
  const weekend = DAYS[new Date().getDay()] === "Sat" || DAYS[new Date().getDay()] === "Sun";
  const zeros = zeroLines(week);
  const friday = DATA.friday.filter((step) => step.week === week);
  const fridayTicks = friday.reduce((sum, step) => sum + Number(step.student) + Number(step.ta1) + Number(step.ta2), 0);
  const tasks = todayTasks(day).filter((task) => state.person === "Everyone" || task.owner === state.person);
  const grouped = people()
    .filter((person) => state.person === "Everyone" || person === state.person)
    .map((person) => {
      const mine = tasks.filter((task) => task.owner === person);
      if (!mine.length) return "";
      return `
        <section class="person-block">
          <div class="person-head"><span class="avatar ${TONE[person] || ""}">${initials(person)}</span><strong>${esc(person)}</strong></div>
          ${mine
            .map((task) => {
              const mark =
                task.ticked == null
                  ? `<i class="flat">No box on the check-off</i>`
                  : task.ticked
                    ? `<i class="tick">Ticked</i>`
                    : `<i class="untick">Not ticked</i>`;
              return `<div class="task"><span>${esc(task.step)}</span>${mark}</div>`;
            })
            .join("")}
        </section>`;
    })
    .join("");

  return `
    <div class="row-head">
      <div>
        <h1>Today</h1>
        <p class="lede">${esc(longDate())}. Week ${week} is the latest week with sales${weekend ? ", and the weekend list below is Friday's" : ""}.</p>
      </div>
      <div class="links">
        <a href="${esc(DATA.booksUrl)}" target="_blank" rel="noreferrer">Fix numbers in the Books</a>
      </div>
    </div>
    <ol class="routine">
      <li><b>1. Look here</b><span>Revenue, cash, and any close check that still says no.</span></li>
      <li><b>2. Find your name</b><span>${esc(DAY_LONG[day])}'s jobs are grouped underneath.</span></li>
      <li><b>3. Tick the sheet</b><span>Boxes live on Daily check-off. This page only reads them.</span></li>
    </ol>
    <section class="stats">
      ${stat("Revenue", money(head.revenue), head.revenueDelta, "higher", "money")}
      ${stat("Gross margin", pct(head.grossMargin), head.grossMarginDelta, "higher", "pct")}
      ${stat("Net income", money(head.netIncome), head.netIncomeDelta, "higher", "money")}
      ${stat("Cash", money(head.cash), head.cashDelta, "higher", "money")}
    </section>
    <div class="split">
      <section class="card alert">
        <h2>${open.length} ${open.length === 1 ? "check needs" : "checks need"} someone</h2>
        <p class="sub">Compared with week ${prior}. Owners come from Who does what.</p>
        ${open.map(checkHtml).join("")}
        ${
          zeros.length
            ? `<p class="note">Week ${week} lines sitting at zero: ${esc(zeros.join("; "))}.</p>`
            : ""
        }
        <p class="sub">Friday close for week ${week}: ${fridayTicks} of ${friday.length * 3} ticks.</p>
        <details>
          <summary>${passing.length} checks are passing</summary>
          ${passing
            .map(
              (check) =>
                `<div class="mini-check"><span>${esc(check.name)}</span><span>${esc(check.result)}</span></div>`
            )
            .join("")}
        </details>
      </section>
      <section class="card">
        <h2>${esc(DAY_LONG[day])}</h2>
        <div class="chips" style="margin-bottom: 8px">
          ${["Everyone", ...people()]
            .map(
              (person) =>
                `<button type="button" data-person="${esc(person)}" class="${state.person === person ? "on" : ""}">${esc(person.split(" ")[0])}</button>`
            )
            .join("")}
        </div>
        ${grouped || `<p class="sub">Nothing on the list for this person today.</p>`}
      </section>
    </div>`;
}

function stat(label, value, delta, better, kind) {
  return `<article class="stat"><span>${label}</span><strong>${value}</strong>${deltaHtml(delta, better, kind)}</article>`;
}

function checkHtml(check) {
  return `
    <article class="check">
      <strong>${esc(check.name)}</strong>
      <span class="result neg">${esc(check.result)}</span>
      <span class="who">${esc(check.owner || "Unassigned")}${check.role ? ` · ${esc(check.role)}` : ""}${check.where ? ` · ${esc(check.where)}` : ""}</span>
    </article>`;
}

function todayTasks(day) {
  const steps = DATA.daily
    .filter((step) => step.week === DATA.latestWeek)
    .map((step) => ({
      step: step.step,
      owner: step.owner,
      ticked: Boolean(step.days[day]),
    }));
  steps.push({
    step: "Review the day's entries and sign off",
    owner: "John Beimfohr",
    ticked: null,
  });
  if (day === "Fri") {
    steps.push({ step: "Lead the Friday close", owner: "John Beimfohr", ticked: null });
  }
  return steps;
}

function renderResults() {
  const week = state.week;
  const prior = week - 1;
  const maxRevenue = Math.max(...DATA.weekly.map((row) => Math.abs(row.revenue || 0)), 1);
  const maxIncome = Math.max(...DATA.weekly.map((row) => Math.abs(row.netIncome || 0)), 1);
  return `
    <div class="row-head">
      <div>
        <h1>Results</h1>
        <p class="lede">Week ${week} against week ${prior > 0 ? prior : "the opening balances"}. A clay pill means the number is off its target.</p>
      </div>
      ${weekChips()}
    </div>
    <div class="charts">
      ${chart("Revenue", DATA.weekly.map((row) => ({ week: row.week, value: row.revenue })), maxRevenue)}
      ${chart("Net income", DATA.weekly.map((row) => ({ week: row.week, value: row.netIncome })), maxIncome, true)}
    </div>
    <section class="kpis">
      ${DATA.kpis
        .map((kpi) => {
          const value = kpi.byWeek[week];
          const before = kpi.byWeek[prior];
          const delta = value == null || before == null ? null : value - before;
          const status = onTarget(kpi, value);
          let deltaText = "No prior week";
          if (delta != null) {
            if (kpi.format === "pct") deltaText = points(delta);
            else if (kpi.format === "ratio") {
              const sign = delta > 0 ? "+" : delta < 0 ? "−" : "";
              deltaText = `${sign}${Math.abs(delta).toFixed(2)}x`;
            } else if (kpi.format === "days") {
              const sign = delta > 0 ? "+" : delta < 0 ? "−" : "";
              deltaText = `${sign}${Math.abs(delta).toFixed(1)} days`;
            } else deltaText = signedMoney(delta);
          }
          const target = kpi.target == null ? "" : `Target ${format(kpi.format, kpi.target)}`;
          const statusLabel = status == null ? "No target" : status ? "On target" : "Off target";
          return `
            <article class="kpi">
              <span class="label">${esc(kpi.name)}</span>
              <span class="value ${value < 0 ? "neg" : ""}">${format(kpi.format, value)}</span>
              <span class="meta ${tone(delta, kpi.better)}">${deltaText}</span>
              <span class="pill ${status == null ? "" : status ? "good" : "bad"}">${statusLabel}${target ? ` · ${esc(target)}` : ""}</span>
            </article>`;
        })
        .join("")}
    </section>
    <div class="split" style="margin-top: 16px">
      <section class="card">
        <h2>What moved</h2>
        <p class="sub">Income statement lines, week ${week} versus week ${prior}.</p>
        ${moverTable(DATA.income, week)}
      </section>
      <section class="card">
        <h2>Balance sheet</h2>
        <p class="sub">End of week ${week} versus the week before.</p>
        ${moverTable(DATA.balance, week)}
      </section>
    </div>
    <section class="card" style="margin-top: 12px">
      <h2>Every week</h2>
      <div class="table-wrap" style="margin-top: 10px">
        <table>
          <thead><tr><th>Week</th><th>Revenue</th><th>COGS</th><th>Gross margin</th><th>Net income</th><th>Cash</th><th>Assets</th></tr></thead>
          <tbody>
            ${DATA.weekly
              .map(
                (row) => `
                <tr class="click-row ${row.week === week ? "on" : ""}" data-week="${row.week}">
                  <td>${row.week}</td>
                  <td>${money(row.revenue)}</td>
                  <td>${money(row.cogs)}</td>
                  <td class="${row.grossMargin < 0 ? "neg" : ""}">${pct(row.grossMargin)}</td>
                  <td class="${row.netIncome < 0 ? "neg" : ""}">${money(row.netIncome)}</td>
                  <td>${money(row.cash)}</td>
                  <td>${money(row.assets)}</td>
                </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>
    </section>`;
}

function chart(title, pointsData, max, diverging = false) {
  return `
    <section class="card chart-card">
      <h3>${title}</h3>
      <div class="chart">
        ${pointsData
          .map((point) => {
            const height = Math.max(4, (Math.abs(point.value || 0) / max) * 100);
            const down = diverging && point.value < 0;
            return `<button type="button" class="${point.week === state.week ? "on" : ""} ${down ? "down" : ""}" data-week="${point.week}" title="Week ${point.week}: ${diverging ? money(point.value) : money(point.value)}">
              <span class="bar" style="height:${height}%"></span>
              <small>${point.week}</small>
            </button>`;
          })
          .join("")}
      </div>
    </section>`;
}

function moverTable(statement, week) {
  const prior = week - 1;
  if (!statement.weeks.includes(prior) && prior !== 0) {
    return `<p class="sub">Week ${week} has no earlier column on this statement.</p>`;
  }
  const rows = statement.lines
    .filter((line) => line.emphasis !== "section" && line.format !== "pct")
    .map((line) => {
      const now = line.byWeek[week];
      const then = line.byWeek[prior];
      if (now == null && then == null) return null;
      const change = (now || 0) - (then || 0);
      const percent = then ? change / Math.abs(then) : null;
      return { name: line.name, now, then, change, percent };
    })
    .filter((row) => row && (Math.abs(row.change) >= 25 || (row.percent != null && Math.abs(row.percent) >= 0.25)))
    .sort((a, b) => Math.abs(b.change) - Math.abs(a.change))
    .slice(0, 8);
  if (!rows.length) return `<p class="sub">No line moved by $25 or 25%.</p>`;
  return `
    <div class="table-wrap">
      <table>
        <thead><tr><th>Line</th><th>Prior</th><th>This week</th><th>Change</th></tr></thead>
        <tbody>
          ${rows
            .map(
              (row) => `<tr>
                <td>${esc(row.name)}</td>
                <td class="${row.then < 0 ? "neg" : ""}">${money(row.then)}</td>
                <td class="${row.now < 0 ? "neg" : ""}">${money(row.now)}</td>
                <td class="${row.change < 0 ? "neg" : ""}">${signedMoney(row.change)}${row.percent == null ? "" : ` · ${pct(row.percent)}`}</td>
              </tr>`
            )
            .join("")}
        </tbody>
      </table>
    </div>`;
}

function renderStatements() {
  const tabs = [
    ["income", "Income statement"],
    ["balance", "Balance sheet"],
    ["cash", "Cash flow"],
  ];
  const current = state.statement === "balance" ? DATA.balance : state.statement === "cash" ? DATA.cashflow : DATA.income;
  const equipment = equipmentNote(state.week);
  return `
    <div class="row-head">
      <div>
        <h1>Statements</h1>
        <p class="lede">Read from the dashboard, which reads the Official Books. Week ${state.week} is highlighted. Pick another week from the column header or the chips.</p>
      </div>
      ${weekChips()}
    </div>
    <div class="seg">
      ${tabs
        .map(
          ([id, label]) =>
            `<button type="button" data-statement="${id}" class="${state.statement === id ? "on" : ""}">${label}</button>`
        )
        .join("")}
    </div>
    ${state.statement === "cash" ? cashTieHtml() : ""}
    ${state.statement === "balance" && equipment ? `<p class="note">${equipment}</p>` : ""}
    ${statementTable(current)}`;
}

function equipmentNote(week) {
  const cost = lineAt(DATA.balance, /^equipment$/i, week);
  const accum = lineAt(DATA.balance, /^accum/i, week);
  if (cost == null || accum == null) return "";
  if (Math.abs(cost + accum) > 0.05) return "";
  return `Equipment is fully depreciated this week. Cost ${money(cost)} and accumulated depreciation ${money(accum)} net to zero.`;
}

function cashTieHtml() {
  const weeks = DATA.weeks;
  const opening = DATA.openingCash;
  const begin = lineAt(DATA.cashflow, /^beginning cash$/i, 1);
  return `
    <section class="card alert" style="margin-bottom: 12px">
      <h2>Cash does not tie</h2>
      <p class="sub">Week ${DATA.latestWeek} ending cash is ${money(DATA.cashTie[DATA.latestWeek].statement)} on this statement and ${money(DATA.cashTie[DATA.latestWeek].books)} on the balance sheet. The statement is ${money(DATA.cashTie[DATA.latestWeek].gap)} lower. That is the open close check.</p>
      <p class="sub">Balance sheet cash started week 0 at ${money(opening)}. Week 1 beginning cash on this statement is ${money(begin)}. The weekly change still differs after that, so the gap moves every week.</p>
      <p class="sub">Depreciation, income tax, and interest are added back on this statement. Those rows are labeled Less, and the amounts are the add-backs.</p>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Week</th><th>Balance sheet</th><th>Statement ending</th><th>Gap</th><th>Books change</th><th>Statement change</th></tr></thead>
          <tbody>
            ${weeks
              .map((week) => {
                const row = DATA.cashTie[week];
                if (!row) return "";
                return `<tr class="${week === state.week ? "on" : ""}">
                  <td>${week}</td>
                  <td>${money(row.books)}</td>
                  <td class="${row.statement < 0 ? "neg" : ""}">${money(row.statement)}</td>
                  <td class="neg">${money(row.gap)}</td>
                  <td class="${row.booksChange < 0 ? "neg" : ""}">${signedMoney(row.booksChange)}</td>
                  <td class="${row.statementChange < 0 ? "neg" : ""}">${signedMoney(row.statementChange)}</td>
                </tr>`;
              })
              .join("")}
          </tbody>
        </table>
      </div>
    </section>`;
}

function statementTable(statement) {
  const weeks = statement.weeks;
  const showTotal = statement.lines.some((line) => line.total != null && line.emphasis !== "section");
  return `
    <div class="sheet">
      <table>
        <thead>
          <tr>
            <th>Line</th>
            ${weeks
              .map(
                (week) =>
                  `<th class="${week === state.week ? "on" : ""}"><button type="button" class="week-btn" data-week="${week}">Week ${week}</button></th>`
              )
              .join("")}
            ${showTotal ? "<th>To date</th>" : ""}
          </tr>
        </thead>
        <tbody>
          ${statement.lines
            .map((line) => {
              const cells = weeks
                .map((week) => {
                  const value = line.byWeek[week];
                  const text = line.emphasis === "section" ? "" : line.format === "pct" ? pct(value) : money(value);
                  return `<td class="${week === state.week ? "on" : ""} ${value < 0 ? "neg" : ""}">${text}</td>`;
                })
                .join("");
              const total =
                showTotal
                  ? `<td class="${line.total < 0 ? "neg" : ""}">${line.emphasis === "section" ? "" : line.format === "pct" ? pct(line.total) : money(line.total)}</td>`
                  : "";
              return `<tr class="${line.emphasis}"><td>${esc(line.name)}</td>${cells}${total}</tr>`;
            })
            .join("")}
        </tbody>
      </table>
    </div>`;
}

function renderPucks() {
  const parts = costParts();
  const max = Math.max(...parts.map((part) => part.amount), 0.01);
  const dates = trackerDates();
  const rows = DATA.tracker.rows.filter((row) => row.date === state.trackerDate);
  const made = rows.reduce((sum, row) => sum + row.made, 0);
  const sold = rows.reduce((sum, row) => sum + row.sold, 0);
  const given = rows.reduce((sum, row) => sum + row.given, 0);
  const damaged = rows.reduce((sum, row) => sum + row.damaged, 0);
  return `
    <div class="row-head">
      <div>
        <h1>Pucks</h1>
        <p class="lede">Cost per puck is ${money(DATA.cost.total)}. That rate feeds every material COGS entry. The daily log is the shop record; Friday's count tab is still empty.</p>
      </div>
    </div>
    <div class="split">
      <section class="card">
        <h2>${money(DATA.cost.total)} a puck</h2>
        <p class="sub">Wood, oil, one clip, two pins, a bag, and a sticker.</p>
        <div class="stack">
          ${parts
            .map(
              (part) => `
              <div class="part">
                <span>${esc(part.label)}</span>
                <span class="track"><span class="fill" style="width:${(part.amount / max) * 100}%"></span></span>
                <strong>${money(part.amount)}</strong>
              </div>`
            )
            .join("")}
        </div>
        ${
          DATA.cost.laborNote
            ? `<p class="note">${esc(DATA.cost.laborNote)} The sheet currently uses ${money(DATA.cost.laborRate)} per person-hour.</p>`
            : ""
        }
        <dl class="defs">
          ${DATA.cost.rows
            .filter((row) => !/total cost per puck|labor rate/i.test(row.label))
            .map(
              (row) =>
                `<div><dt>${esc(row.label)}</dt><dd>${esc(row.display)}${row.unit ? ` ${esc(row.unit)}` : ""}</dd></div>`
            )
            .join("")}
        </dl>
      </section>
      <section class="card">
        <h2>On hand in the log</h2>
        <p class="sub">Last ending count for each scent. This is not the Friday physical count.</p>
        <div class="hand">
          ${DATA.tracker.onHand
            .map(
              (item) =>
                `<article class="stat"><span>${esc(item.scent)}</span><strong>${count(item.onHand)}</strong><em>${esc(item.asOf)}</em></article>`
            )
            .join("")}
        </div>
      </section>
    </div>
    <section class="card" style="margin-top: 12px">
      <div class="row-head">
        <div>
          <h2>Daily log</h2>
          <p class="sub">${state.trackerDate || "No dates yet"} · made ${count(made)} · sold ${count(sold)} · given ${count(given)} · damaged ${count(damaged)}</p>
        </div>
        <select id="tracker-date">${dates
          .map((date) => `<option ${date === state.trackerDate ? "selected" : ""}>${esc(date)}</option>`)
          .join("")}</select>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Scent</th><th>Start</th><th>Made</th><th>Sold</th><th>Given</th><th>Damaged</th><th>Ending</th><th>Sold cost</th></tr></thead>
          <tbody>
            ${rows
              .map(
                (row) => `<tr>
                  <td>${esc(row.scent)}</td>
                  <td>${count(row.start)}</td>
                  <td>${count(row.made)}</td>
                  <td>${count(row.sold)}</td>
                  <td>${count(row.given)}</td>
                  <td>${count(row.damaged)}</td>
                  <td>${count(row.ending)}</td>
                  <td>${money(row.soldCost)}</td>
                </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>
    </section>
    <section class="card" style="margin-top: 12px">
      <h2>Margin and acquisition cost</h2>
      <p class="sub">New customers are still blank, so cost to win a customer cannot be worked out. Marketing, sales labor, and gross profit are on the income statement.</p>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Week</th><th>Marketing</th><th>Sales labor</th><th>Gross profit</th></tr></thead>
          <tbody>
            ${DATA.margin
              .map(
                (row) => `<tr class="${row.week === state.week ? "on" : ""}">
                  <td>${row.week}</td>
                  <td>${money(row.marketing)}</td>
                  <td>${money(row.salesLabor)}</td>
                  <td class="${row.grossProfit < 0 ? "neg" : ""}">${money(row.grossProfit)}</td>
                </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>
    </section>
    <details class="card" style="margin-top: 12px">
      <summary>Cost equations from the Info tab</summary>
      <ul class="eq">
        ${DATA.info
          .map(
            (item) =>
              `<li><strong>${esc(item.name)}</strong> — ${esc(item.formula || "See the example.")}${item.example && item.example !== "–" ? ` Example: ${esc(item.example)}.` : ""} ${item.where ? `Goes to ${esc(item.where)}.` : ""}</li>`
          )
          .join("")}
      </ul>
    </details>`;
}

function costParts() {
  const find = (pattern) => DATA.cost.rows.find((row) => pattern.test(row.label));
  const piece = (label, row, times = 1) => (row ? { label, amount: Math.round(row.value * times * 100) / 100 } : null);
  return [
    piece("Wood", find(/^wood cost per puck$/i)),
    piece("Oil", find(/^oil cost per puck$/i)),
    piece("Clip", find(/^clip/i)),
    piece("Pins", find(/^pin/i), 2),
    piece("Bag", find(/^bag/i)),
    piece("Sticker", find(/^sticker/i)),
  ].filter(Boolean);
}

function renderClose() {
  const week = state.week;
  const daily = DATA.daily.filter((step) => step.week === week);
  const friday = DATA.friday.filter((step) => step.week === week);
  const ticks = friday.reduce((sum, step) => sum + Number(step.student) + Number(step.ta1) + Number(step.ta2), 0);
  const groups = [];
  for (const step of friday) {
    let group = groups.find((item) => item.section === step.section);
    if (!group) {
      group = { section: step.section, steps: [] };
      groups.push(group);
    }
    group.steps.push(step);
  }
  const dayTicks = daily.reduce((sum, step) => sum + Object.values(step.days).filter(Boolean).length, 0);
  return `
    <div class="row-head">
      <div>
        <h1>Close</h1>
        <p class="lede">Live checks come from the Books. The grids are the ticks on Daily check-off and Friday close. Week ${week} has ${dayTicks} daily ticks and ${ticks} of ${friday.length * 3} Friday ticks.</p>
      </div>
      ${weekChips()}
    </div>
    <section class="card alert">
      <h2>Live checks</h2>
      ${DATA.checks
        .map(
          (check) => `
          <article class="check">
            <strong>${esc(check.name)}</strong>
            <span class="result ${check.passing === false ? "neg" : "good"}">${esc(check.result)}</span>
            <span class="who">${check.passing === false ? esc(check.owner || "Unassigned") : "Passing"}${check.where ? ` · ${esc(check.where)}` : ""}</span>
          </article>`
        )
        .join("")}
    </section>
    <section class="card" style="margin-top: 12px">
      <h2>Daily check-off · week ${week}</h2>
      <p class="sub">${daily.length ? `${dayTicks} boxes ticked.` : "This week has no check-off block yet."}</p>
      ${
        daily.length
          ? `<div class="table-wrap"><table>
              <thead><tr><th>Step</th><th>Who</th>${["Mon", "Tue", "Wed", "Thu", "Fri"].map((day) => `<th>${day}</th>`).join("")}</tr></thead>
              <tbody>
                ${daily
                  .map(
                    (step) => `<tr>
                      <td>${esc(step.step)}</td>
                      <td>${esc((step.owner || "").split(" ")[0])}</td>
                      ${["Mon", "Tue", "Wed", "Thu", "Fri"].map((day) => `<td><span class="mark ${step.days[day] ? "on" : ""}"></span></td>`).join("")}
                    </tr>`
                  )
                  .join("")}
              </tbody>
            </table></div>`
          : ""
      }
    </section>
    <section class="card" style="margin-top: 12px">
      <h2>Friday close · week ${week}</h2>
      <p class="sub">${friday.length ? `${ticks} of ${friday.length * 3} ticks. A step is finished when Student, TA1, and TA2 are all marked.` : "No Friday block for this week."}</p>
      ${groups
        .map(
          (group) => `
          <h3 style="margin-top: 14px">${esc(group.section)}</h3>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Step</th><th>Student</th><th>TA1</th><th>TA2</th></tr></thead>
              <tbody>
                ${group.steps
                  .map(
                    (step) => `<tr>
                      <td>${esc(step.step)}</td>
                      <td><span class="mark ${step.student ? "on" : ""}"></span></td>
                      <td><span class="mark ${step.ta1 ? "on" : ""}"></span></td>
                      <td><span class="mark ${step.ta2 ? "on" : ""}"></span></td>
                    </tr>`
                  )
                  .join("")}
              </tbody>
            </table>
          </div>`
        )
        .join("")}
    </section>
    <section class="card" style="margin-top: 12px">
      <h2>Miss log</h2>
      <p class="sub">${DATA.misses.log.length ? "Open items stay here until John marks them fixed." : "No misses are logged. Two clean weeks resets a person to step 1."}</p>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Person</th><th>Not yet fixed</th><th>Last 14 days</th><th>Step</th></tr></thead>
          <tbody>
            ${DATA.misses.people
              .map(
                (person) => `<tr>
                  <td>${esc(person.person)}</td>
                  <td>${count(person.open)}</td>
                  <td>${count(person.recent)}</td>
                  <td>${esc(person.step)}</td>
                </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>
      ${
        DATA.misses.log.length
          ? `<div class="table-wrap" style="margin-top:10px"><table>
              <thead><tr><th>Date</th><th>Person</th><th>Kind</th><th>Step</th><th>Fixed</th></tr></thead>
              <tbody>${DATA.misses.log
                .map(
                  (item) =>
                    `<tr><td>${esc(item.date)}</td><td>${esc(item.person)}</td><td>${esc(item.kind)}</td><td>${esc(item.step)}</td><td>${esc(item.fixed || "Open")}</td></tr>`
                )
                .join("")}</tbody>
            </table></div>`
          : ""
      }
    </section>`;
}

function journalBalances() {
  const totals = new Map();
  for (const row of DATA.journal) {
    const current = totals.get(row.je) || { debit: 0, credit: 0 };
    current.debit += row.debit || 0;
    current.credit += row.credit || 0;
    totals.set(row.je, current);
  }
  const bad = new Set();
  for (const [je, total] of totals) {
    if (Math.abs(total.debit - total.credit) > 0.009) bad.add(je);
  }
  return { totals, bad };
}

function renderJournal() {
  const { bad } = journalBalances();
  const query = state.journalQuery.trim().toLowerCase();
  const period = state.journalPeriod;
  let rows = DATA.journal.filter((row) => {
    if (period !== "all" && String(row.period) !== period) return false;
    if (state.journalBadOnly && !bad.has(row.je)) return false;
    if (!query) return true;
    const hay = [row.je, row.date, row.description, row.account, row.other, row.debit, row.credit]
      .join(" ")
      .toLowerCase();
    return hay.includes(query);
  });
  const shown = rows.slice(0, state.journalLimit);
  const debit = shown.reduce((sum, row) => sum + (row.debit || 0), 0);
  const credit = shown.reduce((sum, row) => sum + (row.credit || 0), 0);
  let stripe = "";
  let on = false;
  const body = shown
    .map((row) => {
      if (row.je !== stripe) {
        stripe = row.je;
        on = !on;
      }
      return `<tr class="${on ? "je-on" : "je-off"}">
        <td>${esc(row.je)}</td>
        <td>${esc(row.date)}</td>
        <td>${row.period ?? ""}</td>
        <td>${esc(row.description)}</td>
        <td>${esc(row.account)}</td>
        <td>${row.debit ? money(row.debit) : ""}</td>
        <td>${row.credit ? money(row.credit) : ""}</td>
      </tr>`;
    })
    .join("");
  const periods = ["all", ...DATA.weeks.map(String)];
  return `
    <div class="row-head">
      <div>
        <h1>Journal</h1>
        <p class="lede">${DATA.journal.length.toLocaleString()} lines from the General Journal. ${bad.size ? `${bad.size} entries are out of balance.` : "Every journal entry balances."} Entries are made in the Books, then they show up here.</p>
      </div>
    </div>
    <div class="filters">
      <input id="journal-q" type="search" placeholder="Search description, account, amount" value="${esc(state.journalQuery)}" />
      <select id="journal-period">
        ${periods
          .map((item) => `<option value="${item}" ${item === state.journalPeriod ? "selected" : ""}>${item === "all" ? "All weeks" : `Week ${item}`}</option>`)
          .join("")}
      </select>
      ${bad.size ? `<label><input id="bad-only" type="checkbox" ${state.journalBadOnly ? "checked" : ""}/> Out of balance only</label>` : ""}
    </div>
    <p class="balance-note">Showing ${shown.length} of ${rows.length} lines · debits ${money(debit)} · credits ${money(credit)}</p>
    <div class="table-wrap">
      <table>
        <thead><tr><th>JE</th><th>Date</th><th>Week</th><th>Description</th><th>Account</th><th>Debit</th><th>Credit</th></tr></thead>
        <tbody>${body || `<tr><td colspan="7">Nothing matches.</td></tr>`}</tbody>
      </table>
    </div>
    ${
      rows.length > shown.length
        ? `<button type="button" class="retry" data-more style="margin-top: 12px">Show more</button>`
        : ""
    }`;
}

function renderTeam() {
  return `
    <div class="row-head">
      <div>
        <h1>Team</h1>
        <p class="lede">${DATA.assignmentsFilled ? `${esc(DATA.assignmentsFilled)} daily assignments are filled in.` : "Roles from Who does what."} The same person owns each job every selling day. John also leads Friday.</p>
      </div>
    </div>
    <div class="people">
      ${DATA.team
        .map((person) => {
          const jobs = DATA.schedule.filter((item) => item.owner === person.name);
          return `
            <article class="person">
              <div class="person-head">
                <span class="avatar ${TONE[person.name] || ""}">${initials(person.name)}</span>
                <div>
                  <h3>${esc(person.name)}</h3>
                  <div class="when">${esc(person.role)}${person.reportsTo ? ` · reports to ${esc(person.reportsTo)}` : ""}</div>
                </div>
              </div>
              <p class="sub" style="margin-top: 10px">${esc(person.blurb)}</p>
              ${
                jobs.length
                  ? `<p><strong>On the daily list</strong></p><ul>${jobs
                      .map(
                        (job) =>
                          `<li>${esc(job.step)} <span class="when">(${job.days.length === 5 ? "Mon–Fri" : job.days.join(", ")})</span></li>`
                      )
                      .join("")}</ul>`
                  : ""
              }
              <p><strong>Owns</strong></p>
              <ul>${person.duties.map((duty) => `<li>${esc(duty)}</li>`).join("")}</ul>
            </article>`;
        })
        .join("")}
    </div>
    <section class="card" style="margin-top: 12px">
      <h2>How a day works</h2>
      <p class="sub">Numbers on the dashboard are live. If one is wrong, fix it in the Official Books and refresh this page.</p>
      <ul class="eq">
        <li>Each morning, open Today, find your name, and do that list.</li>
        <li>After the booth closes, tick Daily check-off. A missing tick means the step did not happen.</li>
        <li>A close check that says no is fixed the same day by the person named on it.</li>
        <li>Friday, John leads the close. Student, TA1, and TA2 each tick their column.</li>
        <li>A missed task with no warning goes in the Miss log. Two clean weeks resets the step.</li>
      </ul>
    </section>`;
}

function storedForecast() {
  try {
    const saved = JSON.parse(localStorage.getItem("lune-forecast") || "null");
    if (!saved || typeof saved !== "object") return { scenario: "steady", endWeek: 14 };
    return saved;
  } catch (error) {
    return { scenario: "steady", endWeek: 14 };
  }
}

function persistForecast() {
  localStorage.setItem("lune-forecast", JSON.stringify(state.forecast));
}

function cents(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function finite(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function incomeSum(pattern) {
  return DATA.weeks.reduce((sum, week) => sum + (lineAt(DATA.income, pattern, week) || 0), 0);
}

function forecastRates() {
  const revenue = incomeSum(/^total revenue$/i);
  const other =
    incomeSum(/^r&d/i) +
    incomeSum(/^supplies expense$/i) +
    incomeSum(/^shipping expense$/i) +
    incomeSum(/^other expense$/i);
  const puck = DATA.cost.rows.find((row) => /total cost per puck/i.test(row.label));
  return {
    cogsRate: incomeSum(/^total cost of goods sold$/i) / revenue,
    feeRate: incomeSum(/^merchant fees$/i) / revenue,
    other: other / DATA.weeks.length,
    rent: 35,
    interest: 25,
    taxRate: 0.3,
    ipad: 40,
    materialRate: incomeSum(/^cogs - material$/i) / revenue,
    unitCost: puck ? puck.value : 1.71,
  };
}

function forecastPresets() {
  const rows = DATA.weeks.map((week) => ({
    revenue: lineAt(DATA.income, /^total revenue$/i, week) || 0,
    labor: lineAt(DATA.income, /^sales - salaries/i, week) || 0,
    marketing: lineAt(DATA.income, /^marketing expense$/i, week) || 0,
  }));
  const avg = (list, key) => list.reduce((sum, row) => sum + row[key], 0) / list.length;
  const quiet = rows.filter((row) => row.revenue < 700);
  const strong = [...rows].sort((a, b) => b.revenue - a.revenue).slice(0, 4);
  const usualMarketing = avg(rows.filter((row) => row.marketing < 100), "marketing");
  return {
    soft: {
      detail: "Revenue and labor are the average of the five quieter weeks, the ones under $700.",
      revenue: avg(quiet, "revenue"),
      labor: avg(quiet, "labor"),
      marketing: avg(quiet, "marketing"),
    },
    steady: {
      detail: "Revenue is the average of all nine weeks. Labor skips week 9, which is blank on the sheet. Marketing skips the week 4 campaign.",
      revenue: avg(rows, "revenue"),
      labor: avg(rows.filter((row) => row.labor > 0), "labor"),
      marketing: usualMarketing,
    },
    strong: {
      detail: "Revenue and labor are the average of the four best weeks. Marketing stays at the ordinary run rate, without another week 4 campaign.",
      revenue: avg(strong, "revenue"),
      labor: avg(strong, "labor"),
      marketing: usualMarketing,
    },
  };
}

function forecastAssumptions() {
  const presets = forecastPresets();
  const rates = forecastRates();
  const name = presets[state.forecast.scenario] ? state.forecast.scenario : "steady";
  const chosen = presets[name];
  const custom = state.forecast.scenario === "custom";
  const start = DATA.latestWeek + 1;
  let endWeek = Number(state.forecast.endWeek) || start + 4;
  if (endWeek < start) endWeek = start + 4;
  if (endWeek > start + 15) endWeek = start + 15;
  return {
    scenario: custom ? "custom" : name,
    detail: custom ? "These are the numbers you typed. Pick Soft, Steady, or Strong to go back to the books." : chosen.detail,
    start,
    endWeek,
    revenue: finite(custom ? state.forecast.revenue : chosen.revenue, chosen.revenue),
    labor: finite(custom ? state.forecast.labor : chosen.labor, chosen.labor),
    marketing: finite(custom ? state.forecast.marketing : chosen.marketing, chosen.marketing),
    cogsRate: finite(custom ? state.forecast.cogsRate : rates.cogsRate, rates.cogsRate),
    feeRate: finite(custom ? state.forecast.feeRate : rates.feeRate, rates.feeRate),
    other: finite(custom ? state.forecast.other : rates.other, rates.other),
    rent: rates.rent,
    interest: rates.interest,
    taxRate: rates.taxRate,
    ipad: rates.ipad,
    materialRate: rates.materialRate,
    unitCost: rates.unitCost,
  };
}

function forecastWeek(week, assumptions) {
  const revenue = cents(assumptions.revenue);
  const cogs = cents(revenue * assumptions.cogsRate);
  const gross = cents(revenue - cogs);
  const labor = cents(assumptions.labor);
  const marketing = cents(assumptions.marketing);
  const rent = cents(assumptions.rent);
  const other = cents(assumptions.other);
  const fees = cents(revenue * assumptions.feeRate);
  const ipad = week % 4 === 1 ? cents(assumptions.ipad) : 0;
  const team = 0;
  const depreciation = 0;
  const opex = cents(labor + marketing + rent + other + fees + ipad + team + depreciation);
  const operating = cents(gross - opex);
  const interest = cents(assumptions.interest);
  const otherIncome = 0;
  const pretax = cents(operating - interest + otherIncome);
  const tax = cents(pretax * assumptions.taxRate);
  const net = cents(pretax - tax);
  return {
    week,
    revenue,
    cogs,
    gross,
    labor,
    marketing,
    rent,
    other,
    fees,
    ipad,
    team,
    depreciation,
    opex,
    operating,
    interest,
    otherIncome,
    pretax,
    tax,
    net,
  };
}

function sumForecast(rows) {
  const total = { week: "total" };
  for (const key of [
    "revenue",
    "cogs",
    "gross",
    "labor",
    "marketing",
    "rent",
    "other",
    "fees",
    "ipad",
    "team",
    "depreciation",
    "opex",
    "operating",
    "interest",
    "otherIncome",
    "pretax",
    "tax",
    "net",
  ]) {
    total[key] = cents(rows.reduce((sum, row) => sum + row[key], 0));
  }
  return total;
}

function actualResults() {
  const revenue = incomeSum(/^total revenue$/i);
  const cogs = incomeSum(/^total cost of goods sold$/i);
  const gross = incomeSum(/^gross profit/i);
  const labor = incomeSum(/^sales - salaries/i);
  const marketing = incomeSum(/^marketing expense$/i);
  const rent = incomeSum(/^byu-i rent/i);
  const other =
    incomeSum(/^r&d/i) +
    incomeSum(/^supplies expense$/i) +
    incomeSum(/^shipping expense$/i) +
    incomeSum(/^other expense$/i) +
    incomeSum(/^fines$/i) +
    incomeSum(/^other rent/i);
  const fees = incomeSum(/^merchant fees$/i);
  const ipad = incomeSum(/i-?pad rent/i);
  const team = incomeSum(/^team building/i);
  const depreciation = incomeSum(/^depreciation expense$/i);
  const opex = incomeSum(/^total operating expenses$/i);
  const operating = incomeSum(/^income from operations$/i);
  const interest = cents(-incomeSum(/^interest expense$/i));
  const otherIncome = cents(incomeSum(/^gain or \(loss\) on sale/i) + incomeSum(/^gain or \(loss\) on hr/i));
  const pretax = incomeSum(/^income before tax$/i);
  const tax = cents(-incomeSum(/^income tax expense$/i));
  const net = incomeSum(/^net income$/i);
  return {
    revenue,
    cogs,
    gross,
    labor,
    marketing,
    rent,
    other,
    fees,
    ipad,
    team,
    depreciation,
    opex,
    operating,
    interest,
    otherIncome,
    pretax,
    tax,
    net,
  };
}

function addResults(left, right) {
  const total = {};
  for (const key of Object.keys(left)) total[key] = cents(left[key] + right[key]);
  return total;
}

function openingBooks() {
  const week = DATA.latestWeek;
  const at = (pattern) => lineAt(DATA.balance, pattern, week) || 0;
  return {
    cash: at(/^cash$/i),
    inventory: at(/^inventory$/i),
    other: cents(at(/^other assets$/i) + at(/^assets in transit$/i) + at(/^consumable supplies/i) + at(/^website domain$/i)),
    equipment: cents(at(/^equipment$/i) + at(/^accum/i)),
    tax: at(/^income tax payable/i),
    wages: at(/^wages payable/i),
    unearned: at(/^unearned revenue/i),
    loan: at(/^loan payable/i),
    equity: at(/^total owners/i),
  };
}

function rollForward(rows, opening) {
  let cash = opening.cash;
  const flow = rows.map((row) => {
    const begin = cents(cash);
    const change = cents(row.net + row.tax + row.depreciation);
    cash = cents(begin + change);
    return { week: row.week, begin, net: row.net, tax: row.tax, change, end: cash };
  });
  const forecast = sumForecast(rows);
  const ending = {
    cash,
    inventory: opening.inventory,
    other: opening.other,
    equipment: opening.equipment,
    tax: cents(opening.tax + forecast.tax),
    wages: opening.wages,
    unearned: opening.unearned,
    loan: opening.loan,
    equity: cents(opening.equity + forecast.net),
  };
  return { flow, ending };
}

function sideTotal(book) {
  return cents(book.cash + book.inventory + book.other + book.equipment);
}

function claimTotal(book) {
  return cents(book.tax + book.wages + book.unearned + book.loan + book.equity);
}

function renderProforma() {
  const assumptions = forecastAssumptions();
  const rows = [];
  for (let week = assumptions.start; week <= assumptions.endWeek; week += 1) rows.push(forecastWeek(week, assumptions));
  const forecast = sumForecast(rows);
  const actual = actualResults();
  const company = addResults(actual, forecast);
  const opening = openingBooks();
  const rolled = rollForward(rows, opening);
  const ending = rolled.ending;
  const assets = sideTotal(ending);
  const claims = claimTotal(ending);
  const balanced = Math.abs(assets - claims) < 0.02;
  const typical = rows.find((row) => row.ipad === 0) || rows[0];
  const ipadWeek = rows.find((row) => row.ipad > 0);
  const price = assumptions.materialRate ? assumptions.unitCost / assumptions.materialRate : null;
  const pucks = price ? assumptions.revenue / price : null;
  const weeksLabel = `Week ${assumptions.start}–${assumptions.endWeek}`;
  const maxRevenue = Math.max(assumptions.revenue, ...DATA.weekly.map((row) => row.revenue || 0), 1);
  const field = (key, label, value, step) => `
    <label>${label}
      <input id="forecast-${key}" data-forecast="${key}" type="number" min="0" step="${step}" value="${value}">
    </label>`;
  const endChoices = [];
  for (let week = assumptions.start; week <= assumptions.start + 15; week += 1) endChoices.push(week);
  const flowRows = [
    ["Revenue", "revenue"],
    ["Cost of goods sold", "cogs"],
    ["Gross profit", "gross", "total"],
    ["Sales labor", "labor"],
    ["Marketing", "marketing"],
    ["Booth rent", "rent"],
    ["Shipping, supplies, and other", "other"],
    ["Merchant fees", "fees"],
    ["iPad rent", "ipad"],
    ["Team building", "team"],
    ["Depreciation", "depreciation"],
    ["Operating expenses", "opex", "total"],
    ["Operating income", "operating", "total"],
    ["Interest", "interest"],
    ["Other income", "otherIncome"],
    ["Income before tax", "pretax", "total"],
    ["Income tax", "tax"],
    ["Net income", "net", "total"],
  ];
  const margin = (row) => (row.revenue ? row.gross / row.revenue : null);
  const operatingMargin = (row) => (row.revenue ? row.operating / row.revenue : null);
  const cells = (pick) =>
    rows.map((row) => `<td class="${pick(row) < 0 ? "neg" : ""}">${money(pick(row))}</td>`).join("") +
    `<td class="on ${pick(forecast) < 0 ? "neg" : ""}">${money(pick(forecast))}</td>` +
    `<td class="${pick(actual) < 0 ? "neg" : ""}">${money(pick(actual))}</td>` +
    `<td class="${pick(company) < 0 ? "neg" : ""}">${money(pick(company))}</td>`;
  return `
    <div class="row-head">
      <div>
        <h1>Pro forma</h1>
        <p class="lede">${weeksLabel} carried forward from weeks 1–${DATA.latestWeek}. ${esc(assumptions.detail)}</p>
      </div>
      <div class="seg">
        <button type="button" data-scenario="soft" class="${assumptions.scenario === "soft" ? "on" : ""}">Soft</button>
        <button type="button" data-scenario="steady" class="${assumptions.scenario === "steady" ? "on" : ""}">Steady</button>
        <button type="button" data-scenario="strong" class="${assumptions.scenario === "strong" ? "on" : ""}">Strong</button>
        ${assumptions.scenario === "custom" ? `<button type="button" class="on">Custom</button>` : ""}
      </div>
    </div>
    <div class="assumptions">
      ${field("revenue", "Revenue each week", cents(assumptions.revenue).toFixed(2), "1")}
      ${field("cogs", "COGS, percent of revenue", (assumptions.cogsRate * 100).toFixed(1), "0.1")}
      ${field("labor", "Sales labor each week", cents(assumptions.labor).toFixed(2), "1")}
      ${field("marketing", "Marketing each week", cents(assumptions.marketing).toFixed(2), "1")}
      ${field("other", "Shipping, supplies, and other", cents(assumptions.other).toFixed(2), "1")}
      ${field("fees", "Merchant fees, percent", (assumptions.feeRate * 100).toFixed(1), "0.1")}
      <label>Last week
        <select id="forecast-end" data-forecast="endWeek">
          ${endChoices.map((week) => `<option value="${week}" ${week === assumptions.endWeek ? "selected" : ""}>Week ${week}</option>`).join("")}
        </select>
      </label>
      <label>Pucks that revenue implies
        <strong>${pucks == null ? "—" : pucks.toFixed(0)} a week</strong>
      </label>
    </div>
    <div class="stats">
      <article class="stat"><span>A typical week</span><strong class="${typical.net < 0 ? "neg" : ""}">${money(typical.net)}</strong><em class="flat">${ipadWeek ? `Week ${ipadWeek.week} nets ${money(ipadWeek.net)} after $40 of iPad rent` : "No iPad rent in this range"}</em></article>
      <article class="stat"><span>Forecast net income</span><strong class="${forecast.net < 0 ? "neg" : ""}">${money(forecast.net)}</strong><em class="flat">${weeksLabel}</em></article>
      <article class="stat"><span>Net income through week ${assumptions.endWeek}</span><strong class="${company.net < 0 ? "neg" : ""}">${money(company.net)}</strong><em class="flat">Weeks 1–${DATA.latestWeek} plus the forecast</em></article>
      <article class="stat"><span>Cash at week ${assumptions.endWeek}</span><strong>${money(ending.cash)}</strong><em class="flat">${money(cents(ending.cash - ending.tax))} if the tax payable is paid</em></article>
    </div>
    <section class="card chart-card">
      <h3>Revenue, then the forecast</h3>
      <div class="chart">
        ${DATA.weekly
          .map((row) => {
            const height = Math.max(4, (Math.abs(row.revenue || 0) / maxRevenue) * 100);
            return `<button type="button" title="Week ${row.week}: ${money(row.revenue)}"><span class="bar" style="height:${height}%"></span><small>${row.week}</small></button>`;
          })
          .join("")}
        ${rows
          .map((row) => {
            const height = Math.max(4, (Math.abs(row.revenue) / maxRevenue) * 100);
            return `<button type="button" class="forward" title="Week ${row.week} forecast: ${money(row.revenue)}"><span class="bar" style="height:${height}%"></span><small>${row.week}</small></button>`;
          })
          .join("")}
      </div>
    </section>
    <section class="card" style="margin-top: 12px">
      <h2>Income statement</h2>
      <p class="sub">Expenses are shown as positive amounts. The gold weeks are the forecast. Weeks 1–${DATA.latestWeek} are the books.</p>
      <div class="sheet">
        <table>
          <thead>
            <tr>
              <th>Line</th>
              ${rows.map((row) => `<th>Wk ${row.week}</th>`).join("")}
              <th class="on">Forecast</th>
              <th>Weeks 1–${DATA.latestWeek}</th>
              <th>Through ${assumptions.endWeek}</th>
            </tr>
          </thead>
          <tbody>
            ${flowRows
              .map(([label, key, kind]) => {
                return `<tr class="${kind || ""}"><td>${label}</td>${cells((row) => row[key])}</tr>`;
              })
              .join("")}
            <tr>
              <td>Gross margin</td>
              ${rows.map((row) => `<td>${pct(margin(row))}</td>`).join("")}
              <td class="on">${pct(margin(forecast))}</td>
              <td>${pct(margin(actual))}</td>
              <td>${pct(margin(company))}</td>
            </tr>
            <tr>
              <td>Operating margin</td>
              ${rows.map((row) => `<td class="${operatingMargin(row) < 0 ? "neg" : ""}">${pct(operatingMargin(row))}</td>`).join("")}
              <td class="on">${pct(operatingMargin(forecast))}</td>
              <td class="${operatingMargin(actual) < 0 ? "neg" : ""}">${pct(operatingMargin(actual))}</td>
              <td>${pct(operatingMargin(company))}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
    <div class="split" style="margin-top: 12px">
      <section class="card">
        <h2>Cash</h2>
        <p class="sub">Starts from balance-sheet cash of ${money(opening.cash)}. Tax is accrued and not paid. Inventory is replaced as it sells, and no new equipment is bought.</p>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Week</th><th>Begin</th><th>Net income</th><th>Tax not paid</th><th>Change</th><th>End</th></tr></thead>
            <tbody>
              ${rolled.flow
                .map(
                  (row) => `<tr>
                    <td>${row.week}</td>
                    <td>${money(row.begin)}</td>
                    <td class="${row.net < 0 ? "neg" : ""}">${money(row.net)}</td>
                    <td>${money(row.tax)}</td>
                    <td class="${row.change < 0 ? "neg" : ""}">${signedMoney(row.change)}</td>
                    <td>${money(row.end)}</td>
                  </tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </section>
      <section class="card">
        <h2>Balance sheet</h2>
        <p class="sub">${balanced ? "Both columns balance." : `The forecast is off by ${money(cents(assets - claims))}.`}</p>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Line</th><th>Week ${DATA.latestWeek}</th><th>Week ${assumptions.endWeek}</th></tr></thead>
            <tbody>
              ${[
                ["Cash", opening.cash, ending.cash],
                ["Inventory", opening.inventory, ending.inventory],
                ["Other current assets", opening.other, ending.other],
                ["Equipment, net", opening.equipment, ending.equipment, "total"],
                ["Total assets", sideTotal(opening), assets, "total"],
                ["Income tax payable", opening.tax, ending.tax],
                ["Wages payable", opening.wages, ending.wages],
                ["Unearned revenue", opening.unearned, ending.unearned],
                ["Loan payable", opening.loan, ending.loan],
                ["Owners' equity", opening.equity, ending.equity],
                ["Liabilities and equity", claimTotal(opening), claims, "total"],
              ]
                .map(
                  ([label, before, after, kind]) => `<tr class="${kind || ""}">
                    <td>${label}</td>
                    <td class="${before < 0 ? "neg" : ""}">${money(before)}</td>
                    <td class="${after < 0 ? "neg" : ""}">${money(after)}</td>
                  </tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </section>
    </div>
    <section class="card" style="margin-top: 12px">
      <h2>What this assumes</h2>
      <ul class="eq">
        <li>A week of revenue is about ${pucks == null ? "—" : pucks.toFixed(0)} pucks at ${price == null ? "—" : money(price)}, from ${money(assumptions.unitCost)} of material cost and the material share of the nine weeks.</li>
        <li>Cost of goods is ${(assumptions.cogsRate * 100).toFixed(1)}% of revenue, merchant fees are ${(assumptions.feeRate * 100).toFixed(1)}%, and booth rent is ${money(assumptions.rent)}. Those match the nine weeks on the books.</li>
        <li>The $2,500 loan stays outstanding. Interest is ${money(assumptions.interest)} a week.</li>
        <li>Equipment is fully depreciated, so the forecast has no depreciation and buys no more equipment.</li>
        <li>Income tax is 30% of pretax, the rate booked whenever the sheet recorded tax. It is accrued, not paid. Week 9's tax is still blank on the books and is not rewritten here.</li>
        <li>iPad rent of $40 falls in weeks 1, 5, 9, and 13. Team building and the week 4 marketing campaign are in the history and are not repeated.</li>
        <li>Cash uses the balance sheet. The cash-flow statement is ${money(Math.abs(DATA.cashTie[DATA.latestWeek].gap))} away from it, and that gap is left out of this forecast.</li>
      </ul>
    </section>`;
}

function render({ keepScroll = false } = {}) {
  const main = document.querySelector("main");
  const scroll = keepScroll && main ? main.scrollTop : 0;
  const active = document.activeElement;
  const activeId = active && active.id;
  const caret = activeId ? active.selectionStart : null;
  $("app").innerHTML = shell();
  const nextMain = document.querySelector("main");
  if (nextMain) nextMain.scrollTop = keepScroll ? scroll : 0;
  if (activeId) {
    const field = document.getElementById(activeId);
    if (field) {
      field.focus();
      if (caret != null && field.setSelectionRange) {
        const point = Math.min(caret, field.value.length);
        field.setSelectionRange(point, point);
      }
    }
  }
}

function go(view) {
  if (!VIEWS.includes(view)) return;
  if (location.hash.slice(1) === view) {
    state.view = view;
    render();
    return;
  }
  location.hash = view;
}

async function fetchBooks() {
  const local = location.hostname === "127.0.0.1" || location.hostname === "localhost";
  if (local) {
    try {
      const response = await fetch("/api/books");
      const payload = await response.json();
      if (!response.ok || payload.error) throw new Error(payload.error || "Could not load the books.");
      payload.host = "local";
      return payload;
    } catch (error) {
      // The local API is down. Fall through to the published snapshot.
    }
  }
  const response = await fetch("books.json", { cache: "no-cache" });
  const payload = await response.json();
  if (!response.ok || payload.error) throw new Error(payload.error || "Could not load the books.");
  payload.host = "static";
  return payload;
}

async function load() {
  try {
    const payload = await fetchBooks();
    accept(payload);
    const hash = location.hash.slice(1);
    state.view = VIEWS.includes(hash) ? hash : "today";
    if (!location.hash) history.replaceState(null, "", "#today");
    render();
  } catch (error) {
    $("app").innerHTML = `<div class="boot"><h1>The books didn't load</h1><p>${esc(error.message)}</p><button type="button" class="retry" id="retry">Try again</button></div>`;
  }
}

async function reload() {
  const button = $("refresh");
  if (button) {
    button.disabled = true;
    button.textContent = "Refreshing…";
  }
  try {
    if (DATA.host === "static") {
      const response = await fetch(`books.json?t=${Date.now()}`, { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok || payload.error) throw new Error(payload.error || "Could not reload the published copy.");
      payload.host = "static";
      accept(payload);
      render({ keepScroll: true });
      return;
    }
    const response = await fetch("/api/refresh", { method: "POST" });
    const payload = await response.json();
    if (!response.ok || payload.error) throw new Error(payload.error || "Refresh failed.");
    payload.host = "local";
    accept(payload);
    render({ keepScroll: true });
  } catch (error) {
    const note = $("fetched");
    if (note) note.textContent = error.message;
    if (button) button.disabled = false;
  }
}

document.addEventListener("click", (event) => {
  const scenarioButton = event.target.closest("[data-scenario]");
  if (scenarioButton) {
    state.forecast = { scenario: scenarioButton.dataset.scenario, endWeek: state.forecast.endWeek || 14 };
    persistForecast();
    render({ keepScroll: true });
    return;
  }
  const viewButton = event.target.closest("[data-view]");
  if (viewButton) {
    go(viewButton.dataset.view);
    return;
  }
  const weekButton = event.target.closest("[data-week]");
  if (weekButton) {
    state.week = Number(weekButton.dataset.week);
    localStorage.setItem("lune-week", String(state.week));
    render({ keepScroll: true });
    return;
  }
  const personButton = event.target.closest("[data-person]");
  if (personButton) {
    state.person = personButton.dataset.person;
    localStorage.setItem("lune-person", state.person);
    render({ keepScroll: true });
    return;
  }
  const statementButton = event.target.closest("[data-statement]");
  if (statementButton) {
    state.statement = statementButton.dataset.statement;
    render({ keepScroll: true });
    return;
  }
  if (event.target.closest("[data-more]")) {
    state.journalLimit += 200;
    render({ keepScroll: true });
    return;
  }
  if (event.target.id === "refresh") reload();
  if (event.target.id === "retry") load();
});

document.addEventListener("change", (event) => {
  if (event.target.id === "tracker-date") {
    state.trackerDate = event.target.value;
    render({ keepScroll: true });
  }
  if (event.target.id === "journal-period") {
    state.journalPeriod = event.target.value;
    state.journalLimit = 150;
    render({ keepScroll: true });
  }
  if (event.target.id === "bad-only") {
    state.journalBadOnly = event.target.checked;
    state.journalLimit = 150;
    render({ keepScroll: true });
  }
  const forecastField = event.target.dataset.forecast;
  if (!forecastField) return;
  const value = Number(event.target.value);
  if (!Number.isFinite(value)) return;
  if (forecastField === "endWeek") {
    state.forecast.endWeek = value;
    persistForecast();
    render({ keepScroll: true });
    return;
  }
  const current = forecastAssumptions();
  const next = {
    scenario: "custom",
    endWeek: current.endWeek,
    revenue: current.revenue,
    labor: current.labor,
    marketing: current.marketing,
    cogsRate: current.cogsRate,
    feeRate: current.feeRate,
    other: current.other,
  };
  if (forecastField === "cogs") next.cogsRate = value / 100;
  else if (forecastField === "fees") next.feeRate = value / 100;
  else next[forecastField] = value;
  state.forecast = next;
  persistForecast();
  render({ keepScroll: true });
});

document.addEventListener("input", (event) => {
  if (event.target.id !== "journal-q") return;
  state.journalQuery = event.target.value;
  state.journalLimit = 150;
  render({ keepScroll: true });
});

window.addEventListener("hashchange", () => {
  const next = location.hash.slice(1) || "today";
  if (!VIEWS.includes(next) || next === state.view) return;
  state.view = next;
  render();
});

load();
