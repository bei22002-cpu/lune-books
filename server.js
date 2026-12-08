const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const PORT = Number(process.env.PORT) || 4173;
const ROOT = __dirname;
const PUBLIC = path.join(ROOT, "public");
const DATA = path.join(ROOT, "data");
const DASHBOARD_ID = "153R0yMZH8olIIGs5UkWERduM7eyQva0fnVoZS5Y4vqI";
const BOOKS_FALLBACK =
  "https://docs.google.com/spreadsheets/d/1bFOvOWcr2hKDmEVpTWf3PD1G4LhZtI_PjblSFJl5swI/edit";
const DASHBOARD_URL = `https://docs.google.com/spreadsheets/d/${DASHBOARD_ID}/edit`;

const SHEETS = [
  "Overview",
  "Income Statement",
  "Balance Sheet",
  "Cash Flows",
  "General Journal",
  "Daily check-off",
  "Friday close",
  "Puck Cost Setup",
  "Puck Daily Tracker",
  "Margin & CAC",
  "Miss log",
  "KPIs",
  "Info",
  "Who does what",
];

const KPI_DEFS = [
  { id: "revenue", name: "Revenue", better: "higher", format: "money" },
  { id: "revGrowth", name: "Revenue growth vs last week", better: "higher", format: "pct" },
  { id: "gm", name: "Gross margin", better: "higher", format: "pct" },
  { id: "om", name: "Operating margin", better: "higher", format: "pct" },
  { id: "nm", name: "Net margin", better: "higher", format: "pct" },
  { id: "opex", name: "Operating expenses as % of revenue", better: "lower", format: "pct" },
  { id: "mkt", name: "Marketing as % of revenue", better: "lower", format: "pct" },
  { id: "labor", name: "Labor as % of revenue", better: "lower", format: "pct" },
  { id: "waste", name: "Waste & shrinkage as % of COGS", better: "lower", format: "pct" },
  { id: "fees", name: "Merchant fees as % of revenue", better: "lower", format: "pct" },
  { id: "cash", name: "Cash at end of week", better: "higher", format: "money" },
  { id: "cashChg", name: "Change in cash", better: "higher", format: "money" },
  { id: "current", name: "Current ratio", better: "higher", format: "ratio" },
  { id: "debt", name: "Debt to assets", better: "lower", format: "pct" },
  { id: "dio", name: "Days of inventory on hand", better: "lower", format: "days" },
  { id: "niYtd", name: "Net income to date", better: "higher", format: "money" },
];

const CHECK_OWNERS = [
  [/cfo signed/i, "John Beimfohr", "CFO"],
  [/ceo signed/i, "CEO", "CEO"],
  [/inventory/i, "Trey Tucker", "Revenue & Cost Accountant"],
  [/consumable/i, "Shaylee Ahnders", "Controller"],
  [/unearned/i, "Trey Tucker", "Revenue & Cost Accountant"],
  [/transit/i, "Sam Isaksen", "Treasurer"],
  [/labor/i, "Sam Isaksen", "Treasurer"],
  [/bank|cash flow/i, "Sam Isaksen", "Treasurer"],
  [/journal|balance sheet|red/i, "Shaylee Ahnders", "Controller"],
];

const DAILY_OWNERS = [
  [/sales/i, "Trey Tucker"],
  [/cogs/i, "Trey Tucker"],
  [/receipt/i, "Shaylee Ahnders"],
  [/transit/i, "Sam Isaksen"],
  [/unearned|prepaid/i, "Trey Tucker"],
  [/hour|labor/i, "Sam Isaksen"],
  [/debit/i, "Shaylee Ahnders"],
  [/red|balance/i, "Shaylee Ahnders"],
];

const SCHEDULE = [
  {
    step: "Collect receipts and enter them in the General Journal",
    owner: "Shaylee Ahnders",
    days: ["Mon", "Tue", "Wed", "Thu", "Fri"],
  },
  {
    step: "Record today's sales, one entry per channel",
    owner: "Trey Tucker",
    days: ["Mon", "Tue", "Wed", "Thu", "Fri"],
  },
  {
    step: "Record COGS for everything sold, by scent",
    owner: "Trey Tucker",
    days: ["Mon", "Tue", "Wed", "Thu", "Fri"],
  },
  {
    step: "Log orders not yet arrived in Assets in Transit",
    owner: "Sam Isaksen",
    days: ["Mon", "Tue", "Wed", "Thu", "Fri"],
  },
  {
    step: "Log prepaid orders in Unearned Revenue",
    owner: "Trey Tucker",
    days: ["Mon", "Tue", "Wed", "Thu", "Fri"],
  },
  {
    step: "Log today's hours on the Labor tab",
    owner: "Sam Isaksen",
    days: ["Mon", "Tue", "Wed", "Thu", "Fri"],
  },
  {
    step: "Check Debits = Credits and no red mark on the Balance Sheet",
    owner: "Shaylee Ahnders",
    days: ["Mon", "Tue", "Wed", "Thu", "Fri"],
  },
  {
    step: "Review the day's entries and sign off",
    owner: "John Beimfohr",
    days: ["Mon", "Tue", "Wed", "Thu", "Fri"],
  },
  {
    step: "Lead the Friday close",
    owner: "John Beimfohr",
    days: ["Fri"],
  },
];

const REPORTS_TO = {
  CFO: "CEO",
  Controller: "CFO",
  "Revenue & Cost Accountant": "CFO",
  Treasurer: "CFO",
  "Card holder": "Controller",
};

function slug(name) {
  return name.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "");
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  const src = String(text).replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        cell += c;
      }
      continue;
    }
    if (c === '"') {
      quoted = true;
      continue;
    }
    if (c === ",") {
      row.push(cell);
      cell = "";
      continue;
    }
    if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some((value) => String(value).trim() !== "")) rows.push(row);
      row = [];
      cell = "";
      continue;
    }
    cell += c;
  }
  if (cell.length || row.length) {
    row.push(cell);
    if (row.some((value) => String(value).trim() !== "")) rows.push(row);
  }
  return rows;
}

function parseNum(raw, mode = "value") {
  let text = String(raw ?? "")
    .replace(/^\uFEFF/, "")
    .trim();
  if (!text) return null;
  if (/^[-–—]$/.test(text)) return mode === "target" ? null : 0;
  const negative = /^\(.*\)$/.test(text) || text.startsWith("-");
  const percent = text.includes("%");
  text = text
    .replace(/^\((.*)\)$/, "$1")
    .replace(/[$,]/g, "")
    .replace(/%/g, "")
    .replace(/x$/i, "")
    .replace(/\s*days?$/i, "")
    .trim();
  if (!text || text === "-" || text === "–") return mode === "target" ? null : 0;
  const value = Number(text);
  if (!Number.isFinite(value)) return null;
  const signed = negative ? -Math.abs(value) : value;
  if (percent) return Math.round((signed / 100) * 1e6) / 1e6;
  return Math.round(signed * 100) / 100;
}

function ownerFor(name) {
  for (const [pattern, person, role] of CHECK_OWNERS) {
    if (pattern.test(name)) return { owner: person, role };
  }
  return { owner: "", role: "" };
}

function dailyOwner(step) {
  for (const [pattern, person] of DAILY_OWNERS) {
    if (pattern.test(step)) return person;
  }
  return "";
}

function findLine(lines, pattern) {
  return lines.find((line) => pattern.test(line.name));
}

function at(lines, pattern, week) {
  const line = findLine(lines, pattern);
  if (!line || line.byWeek[week] == null) return null;
  return line.byWeek[week];
}

function div(a, b) {
  if (a == null || b == null || b === 0) return null;
  return a / b;
}

function parseStatement(rows) {
  if (!rows.length) return { weeks: [], lines: [] };
  const header = rows[0];
  const weekCols = [];
  header.forEach((cell, index) => {
    const match = String(cell).match(/Week\s+(\d+)/i);
    if (match) weekCols.push({ week: Number(match[1]), index });
  });
  const lastWeekIndex = weekCols.length ? weekCols[weekCols.length - 1].index : -1;
  let totalIndex = null;
  for (let i = header.length - 1; i > lastWeekIndex; i--) {
    if (!String(header[i] || "").trim()) {
      const hasValue = rows.slice(1, 6).some((row) => String(row[i] || "").trim());
      if (hasValue) totalIndex = i;
      break;
    }
    if (/total/i.test(header[i])) {
      totalIndex = i;
      break;
    }
  }

  const lines = [];
  for (const row of rows.slice(1)) {
    const name = String(row[0] || "").trim();
    if (!name || /ties to/i.test(name) || /^memo/i.test(name)) continue;
    const byWeek = {};
    const raw = [];
    for (const col of weekCols) {
      const cell = row[col.index];
      raw.push(cell);
      byWeek[col.week] = parseNum(cell);
    }
    const sample = raw.find((cell) => String(cell || "").trim() && !/^[-–—]$/.test(String(cell).trim()));
    const isPercent = String(sample || "").includes("%");
    const allBlank = weekCols.every((col) => String(row[col.index] || "").trim() === "");
    const format = isPercent ? "pct" : "money";
    let emphasis = "line";
    if (allBlank) emphasis = "section";
    else if (format === "pct") emphasis = "ratio";
    else if (
      /^(total|gross profit|gross margin|income from|income before|net income|net cash|net change|ending cash|ebitda)/i.test(
        name
      )
    ) {
      emphasis = "total";
    }
    lines.push({
      name: name.replace(/:$/, ""),
      emphasis,
      format,
      byWeek,
      total: totalIndex == null ? null : parseNum(row[totalIndex]),
    });
  }
  return { weeks: weekCols.map((col) => col.week), lines };
}

function parseChecks(rows) {
  const start = rows.findIndex((row) => String(row[0] || "").trim().toLowerCase() === "check");
  if (start === -1) return [];
  const checks = [];
  for (const row of rows.slice(start + 1)) {
    const name = String(row[0] || "").trim();
    if (!name) continue;
    if (/needing attention/i.test(name)) break;
    let passing = null;
    const passingCell = String(row[2] || "").trim();
    if (/^yes$/i.test(passingCell)) passing = true;
    else if (/^no$/i.test(passingCell)) passing = false;
    else {
      const found = row.find((cell) => /^(yes|no)$/i.test(String(cell).trim()));
      if (found) passing = /^yes$/i.test(String(found).trim());
    }
    const resultCell = String(row[1] || "").trim();
    const fallback = passing == null ? "" : passing ? (/says ok/i.test(name) ? "OK" : "Yes") : "No";
    const result = resultCell || fallback;
    const where = String(row[3] || "").trim();
    const who = ownerFor(name);
    checks.push({
      name,
      result: result || "—",
      passing,
      where,
      owner: who.owner,
      role: who.role,
    });
  }
  return checks;
}

function parseJournal(rows) {
  const header = (rows[0] || []).map((cell) => String(cell).trim().toLowerCase());
  const col = (...names) => header.findIndex((cell) => names.some((name) => cell.includes(name)));
  const je = col("je");
  const date = col("date");
  const period = col("period");
  const description = col("description");
  const other = col("other");
  const account = col("account");
  const debit = col("debit");
  const credit = col("credit");
  const entries = [];
  for (const row of rows.slice(1)) {
    const item = {
      je: String(row[je] || "").trim(),
      date: String(row[date] || "").trim(),
      period: parseNum(row[period]),
      description: String(row[description] || "").trim(),
      other: String(row[other] || "").trim(),
      account: String(row[account] || "").trim(),
      debit: parseNum(row[debit]) || 0,
      credit: parseNum(row[credit]) || 0,
    };
    if (!item.description && !item.account && !item.debit && !item.credit) continue;
    if (item.period != null) item.period = Math.round(item.period);
    entries.push(item);
  }
  return entries;
}

function parseDaily(rows) {
  const items = [];
  for (const row of rows) {
    const week = String(row[0] || "").trim();
    const step = String(row[1] || "").trim();
    if (!/^\d+$/.test(week) || !step) continue;
    const days = {};
    ["Mon", "Tue", "Wed", "Thu", "Fri"].forEach((day, index) => {
      days[day] = /^true$/i.test(String(row[index + 2] || "").trim());
    });
    items.push({ week: Number(week), step, owner: dailyOwner(step), days });
  }
  return items;
}

function parseFriday(rows) {
  const items = [];
  for (const row of rows) {
    const week = String(row[0] || "").trim();
    const section = String(row[1] || "").trim();
    const step = String(row[2] || "").trim();
    if (!/^\d+$/.test(week) || !step) continue;
    items.push({
      week: Number(week),
      section: section || "Other",
      step,
      student: /^true$/i.test(String(row[3] || "")),
      ta1: /^true$/i.test(String(row[4] || "")),
      ta2: /^true$/i.test(String(row[5] || "")),
    });
  }
  return items;
}

function parseMiss(rows) {
  const people = [];
  const log = [];
  let inLog = false;
  for (const row of rows) {
    const name = String(row[0] || "").trim();
    if (!name) continue;
    if (/^log$/i.test(name)) {
      inLog = true;
      continue;
    }
    if (/miss log|^person$|^date caught/i.test(name)) continue;
    if (inLog && /\d/.test(name)) {
      log.push({
        date: name,
        person: String(row[1] || "").trim(),
        note: String(row[2] || "").trim(),
        kind: String(row[3] || "").trim(),
        step: String(row[4] || "").trim(),
        fixed: String(row[5] || "").trim(),
      });
      continue;
    }
    if (!inLog && String(row[3] || "").trim()) {
      people.push({
        person: name,
        open: parseNum(row[1]) ?? 0,
        recent: parseNum(row[2]) ?? 0,
        step: String(row[3] || "").trim(),
      });
    }
  }
  return { people, log };
}

function parseCost(rows) {
  const items = [];
  for (const row of rows) {
    const label = String(row[0] || "").trim();
    const raw = String(row[1] || "").trim();
    if (!label || !raw || /input \/ calculation/i.test(label)) continue;
    if (/^puck cost setup/i.test(label)) continue;
    const value = parseNum(raw);
    if (value == null) continue;
    items.push({
      label,
      value,
      display: raw,
      unit: String(row[2] || "").trim(),
      notes: String(row[3] || "").trim(),
    });
  }
  const total = items.find((item) => /^total cost per puck$/i.test(item.label));
  const labor = items.find((item) => /labor rate/i.test(item.label));
  return {
    rows: items,
    total: total ? total.value : null,
    laborRate: labor ? labor.value : null,
    laborNote: labor ? labor.notes : "",
  };
}

function parseTracker(rows) {
  const parsed = [];
  let ok = 0;
  let bad = 0;
  for (const row of rows) {
    const date = String(row[0] || "").trim();
    const scent = String(row[1] || "").trim();
    if (!/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\b/i.test(date) || !scent) continue;
    const count = (index) => {
      const value = parseNum(row[index]);
      return value == null ? 0 : value;
    };
    const start = count(2);
    const made = count(3);
    const sold = count(4);
    const given = count(5);
    const damaged = count(6);
    const endingCell = parseNum(row[7]);
    const ending = endingCell == null ? start + made - sold - given - damaged : endingCell;
    if (endingCell == null || Math.abs(start + made - sold - given - damaged - endingCell) < 0.02) ok += 1;
    else bad += 1;
    parsed.push({
      date,
      scent,
      start,
      made,
      sold,
      given,
      damaged,
      ending,
      unitCost: parseNum(row[18]),
      soldCost: parseNum(row[19]) || 0,
      giveawayCost: parseNum(row[20]) || 0,
      damagedCost: parseNum(row[21]) || 0,
    });
  }
  const onHand = [];
  const seen = new Map();
  for (const row of parsed) seen.set(row.scent, row);
  for (const row of seen.values()) {
    onHand.push({ scent: row.scent, onHand: row.ending, asOf: row.date });
  }
  return { rows: parsed, onHand, checks: { ok, bad } };
}

function parseMargin(rows) {
  const weeks = [];
  for (const row of rows) {
    const label = String(row[0] || "").trim();
    const match = label.match(/^Week\s+(\d+)/i);
    if (!match) continue;
    weeks.push({
      week: Number(match[1]),
      marketing: parseNum(row[1]) || 0,
      salesLabor: parseNum(row[2]) || 0,
      grossProfit: parseNum(row[6]) || 0,
    });
  }
  return weeks;
}

function parseInfo(rows) {
  const start = rows.findIndex((row) => /^equation$/i.test(String(row[0] || "").trim()));
  if (start === -1) return [];
  const items = [];
  let group = "";
  for (const row of rows.slice(start + 1)) {
    const name = String(row[0] || "").trim();
    const formula = String(row[1] || "").trim();
    const example = String(row[2] || "").trim();
    const where = String(row[3] || "").trim();
    if (!name) continue;
    if (!formula && !example) {
      group = name;
      continue;
    }
    items.push({ group, name, formula, example, where });
  }
  return items;
}

function parseTeam(rows) {
  const people = [];
  for (const row of rows) {
    const dutiesRaw = String(row[2] || "");
    if (!/•/.test(dutiesRaw)) continue;
    const roleBlock = String(row[0] || "").split(/\r?\n/);
    const role = (roleBlock[0] || "").trim();
    const blurb = roleBlock.slice(1).join(" ").trim();
    const duties = dutiesRaw
      .split(/\r?\n/)
      .map((line) => line.replace(/^•\s*/, "").trim())
      .filter(Boolean);
    const name = String(row[1] || "").trim() || "Unassigned";
    people.push({
      name,
      role,
      blurb,
      duties,
      reportsTo: REPORTS_TO[role] || "",
    });
  }
  return people;
}

function matchKpi(name) {
  const ordered = [...KPI_DEFS].sort((a, b) => b.name.length - a.name.length);
  return ordered.find((def) => name === def.name || name.startsWith(`${def.name} `) || name.startsWith(`${def.name}(`));
}

function parseTargets(rows) {
  const targets = {};
  const better = {};
  let inScorecard = false;
  for (const row of rows) {
    const name = String(row[0] || "").trim();
    if (/week by week/i.test(name)) break;
    if (/^kpi$/i.test(name)) {
      inScorecard = true;
      continue;
    }
    if (!inScorecard) continue;
    const def = matchKpi(name);
    if (!def) continue;
    targets[def.id] = parseNum(row[2], "target");
    const word = String(row[1] || "").trim().toLowerCase();
    if (word) better[def.id] = word.includes("low") ? "lower" : "higher";
  }
  return { targets, better };
}

function findBooksUrl(rows) {
  for (const row of rows) {
    for (const cell of row) {
      const match = String(cell).match(/https:\/\/docs\.google\.com\/spreadsheets\/d\/[a-zA-Z0-9_-]+/);
      if (match && !match[0].includes(DASHBOARD_ID)) return match[0];
    }
  }
  return BOOKS_FALLBACK;
}

function build(sheets, source) {
  const overview = parseCsv(sheets.Overview || "");
  const income = parseStatement(parseCsv(sheets["Income Statement"] || ""));
  const balance = parseStatement(parseCsv(sheets["Balance Sheet"] || ""));
  const cashflow = parseStatement(parseCsv(sheets["Cash Flows"] || ""));
  const checks = parseChecks(overview);
  const journal = parseJournal(parseCsv(sheets["General Journal"] || ""));
  const daily = parseDaily(parseCsv(sheets["Daily check-off"] || ""));
  const friday = parseFriday(parseCsv(sheets["Friday close"] || ""));
  const misses = parseMiss(parseCsv(sheets["Miss log"] || ""));
  const cost = parseCost(parseCsv(sheets["Puck Cost Setup"] || ""));
  const tracker = parseTracker(parseCsv(sheets["Puck Daily Tracker"] || ""));
  const margin = parseMargin(parseCsv(sheets["Margin & CAC"] || ""));
  const info = parseInfo(parseCsv(sheets.Info || ""));
  const team = parseTeam(parseCsv(sheets["Who does what"] || ""));
  const targetInfo = parseTargets(parseCsv(sheets.KPIs || ""));

  const operatingWeeks = income.weeks.filter((week) => week > 0);
  if (!operatingWeeks.length) throw new Error("Income statement had no weeks.");

  const latestWeek = Math.max(...operatingWeeks);
  const kpis = KPI_DEFS.map((def) => ({
    ...def,
    better: targetInfo.better[def.id] || def.better,
    target: Object.prototype.hasOwnProperty.call(targetInfo.targets, def.id)
      ? targetInfo.targets[def.id]
      : null,
    byWeek: {},
  }));
  const byId = Object.fromEntries(kpis.map((kpi) => [kpi.id, kpi]));

  const weekly = [];
  for (const week of operatingWeeks) {
    const revenue = at(income.lines, /^total revenue$/i, week);
    const prevRevenue = at(income.lines, /^total revenue$/i, week - 1);
    const material = at(income.lines, /^cogs - material$/i, week);
    const cogsWages = at(income.lines, /^cogs - salaries/i, week) || 0;
    const salesWages = at(income.lines, /^sales - salaries/i, week) || 0;
    const documented = at(income.lines, /^documented waste$/i, week) || 0;
    const unknown = at(income.lines, /^unknown waste/i, week) || 0;
    const cogs = at(income.lines, /^total cost of goods/i, week);
    const grossProfit = at(income.lines, /^gross profit/i, week);
    const marketing = at(income.lines, /^marketing expense$/i, week) || 0;
    const opex = at(income.lines, /^total operating expenses$/i, week);
    const operating = at(income.lines, /^income from operations$/i, week);
    const netIncome = at(income.lines, /^net income$/i, week);
    const fees = at(income.lines, /^merchant fees$/i, week) || 0;
    const cash = at(balance.lines, /^cash$/i, week);
    const priorCash = at(balance.lines, /^cash$/i, week - 1);
    const inventory = at(balance.lines, /^inventory$/i, week);
    const currentAssets = at(balance.lines, /^total current assets/i, week);
    const currentLiab = at(balance.lines, /^total current liabilities$/i, week);
    const liabilities = at(balance.lines, /^total liabilities$/i, week);
    const assets = at(balance.lines, /^total assets$/i, week);
    const retained = at(balance.lines, /^retained earnings$/i, week);

    const values = {
      revenue,
      revGrowth: div(revenue == null || prevRevenue == null ? null : revenue - prevRevenue, prevRevenue),
      gm: div(grossProfit, revenue),
      om: div(operating, revenue),
      nm: div(netIncome, revenue),
      opex: div(opex, revenue),
      mkt: div(marketing, revenue),
      labor: div(cogsWages + salesWages, revenue),
      waste: div(documented + unknown, cogs),
      fees: div(fees, revenue),
      cash,
      cashChg: cash == null || priorCash == null ? null : Math.round((cash - priorCash) * 100) / 100,
      current: div(currentAssets, currentLiab),
      debt: div(liabilities, assets),
      dio: div(inventory, material) == null ? null : div(inventory, material) * 7,
      niYtd: retained,
    };
    for (const kpi of kpis) byId[kpi.id].byWeek[week] = values[kpi.id];
    weekly.push({
      week,
      revenue,
      cogs,
      grossMargin: values.gm,
      netIncome,
      cash,
      assets,
    });
  }

  const cashTie = {};
  for (const week of operatingWeeks) {
    const statement = at(cashflow.lines, /^ending cash$/i, week);
    const books = at(balance.lines, /^cash$/i, week);
    const statementChange = at(cashflow.lines, /^net change in cash$/i, week);
    const priorBooks = at(balance.lines, /^cash$/i, week - 1);
    if (statement == null && books == null) continue;
    cashTie[week] = {
      statement,
      books,
      gap: statement == null || books == null ? null : Math.round((statement - books) * 100) / 100,
      statementChange,
      booksChange: books == null || priorBooks == null ? null : Math.round((books - priorBooks) * 100) / 100,
    };
  }

  const previous = latestWeek - 1;
  const latestRow = weekly.find((row) => row.week === latestWeek);
  const priorRow = weekly.find((row) => row.week === previous);
  const subtract = (now, then) => (now == null || then == null ? null : Math.round((now - then) * 100) / 100);

  const boxes = parseCsv(sheets["Who does what"] || "").find((row) =>
    /boxes filled/i.test(String(row[0] || ""))
  );
  const filledCount = boxes ? String(boxes[1] || "").trim() : "";
  const filledTotal = boxes ? String(boxes[2] || "").replace(/^of\s+/i, "").trim() : "";

  return {
    fetchedAt: new Date().toISOString(),
    source,
    dashboardUrl: DASHBOARD_URL,
    booksUrl: findBooksUrl(overview),
    latestWeek,
    weeks: operatingWeeks,
    attentionCount: checks.filter((check) => check.passing === false).length,
    assignmentsFilled: filledCount ? `${filledCount} of ${filledTotal}` : "",
    headlines: {
      revenue: latestRow?.revenue ?? null,
      revenueDelta: subtract(latestRow?.revenue, priorRow?.revenue),
      grossMargin: byId.gm.byWeek[latestWeek],
      grossMarginDelta:
        byId.gm.byWeek[latestWeek] == null || byId.gm.byWeek[previous] == null
          ? null
          : byId.gm.byWeek[latestWeek] - byId.gm.byWeek[previous],
      netIncome: latestRow?.netIncome ?? null,
      netIncomeDelta: subtract(latestRow?.netIncome, priorRow?.netIncome),
      cash: latestRow?.cash ?? null,
      cashDelta: byId.cashChg.byWeek[latestWeek],
    },
    weekly,
    checks,
    kpis,
    income,
    balance,
    cashflow,
    cashTie,
    openingCash: at(balance.lines, /^cash$/i, 0),
    daily,
    friday,
    schedule: SCHEDULE,
    team,
    misses,
    cost,
    tracker: { rows: tracker.rows, onHand: tracker.onHand },
    margin,
    info,
    journal,
  };
}

function summarize(model) {
  const open = model.checks.filter((check) => check.passing === false);
  console.log(
    [
      `Week ${model.latestWeek}`,
      `${open.length} close checks open`,
      `${model.journal.length} journal lines`,
      `${model.tracker.rows.length} puck rows`,
      `${model.team.length} roles`,
      `${model.daily.length} daily steps`,
      `${model.friday.length} Friday steps`,
      model.source,
    ].join(" · ")
  );
  for (const check of open) {
    console.log(`  open: ${check.name} = ${check.result} (${check.owner})`);
  }
}

async function fetchSheet(name) {
  const url = `https://docs.google.com/spreadsheets/d/${DASHBOARD_ID}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(name)}`;
  const response = await fetch(url, {
    headers: { "User-Agent": "LuneBooks/1.0" },
    signal: AbortSignal.timeout(25000),
  });
  if (!response.ok) throw new Error(`${name} returned ${response.status}`);
  const text = await response.text();
  if (/<!DOCTYPE html>|<html/i.test(text.slice(0, 400))) {
    throw new Error(`${name} did not return a sheet`);
  }
  return text;
}

function readCached(name) {
  const file = path.join(DATA, `${slug(name)}.csv`);
  if (!fs.existsSync(file)) return null;
  return fs.readFileSync(file, "utf8");
}

function writeCached(name, text) {
  fs.mkdirSync(DATA, { recursive: true });
  fs.writeFileSync(path.join(DATA, `${slug(name)}.csv`), text);
}

async function loadSheets(allowNetwork) {
  const sheets = {};
  const problems = [];
  await Promise.all(
    SHEETS.map(async (name) => {
      if (!allowNetwork) {
        const cached = readCached(name);
        if (cached == null) throw new Error(`Missing cached sheet: ${name}`);
        sheets[name] = cached;
        return;
      }
      try {
        const text = await fetchSheet(name);
        writeCached(name, text);
        sheets[name] = text;
      } catch (error) {
        const cached = readCached(name);
        if (cached == null) throw error;
        problems.push(`${name}: ${error.message}`);
        sheets[name] = cached;
      }
    })
  );
  return { sheets, problems };
}

let model = null;
let refreshing = null;

async function refresh(allowNetwork = true) {
  const { sheets, problems } = await loadSheets(allowNetwork);
  model = build(sheets, problems.length ? "mixed" : allowNetwork ? "live" : "cache");
  if (problems.length) model.warning = problems.join(" ");
  fs.mkdirSync(DATA, { recursive: true });
  fs.writeFileSync(path.join(DATA, "books.json"), JSON.stringify(model));
  summarize(model);
  return model;
}

function ensureFresh() {
  if (!refreshing) {
    refreshing = refresh(true).finally(() => {
      refreshing = null;
    });
  }
  return refreshing;
}

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json; charset=utf-8",
};

function send(res, status, body, type = "text/plain; charset=utf-8") {
  res.writeHead(status, {
    "Content-Type": type,
    "Cache-Control": "no-store",
  });
  res.end(body);
}

function sendJson(res, status, payload) {
  send(res, status, JSON.stringify(payload), "application/json; charset=utf-8");
}

function startServer() {
  fs.mkdirSync(PUBLIC, { recursive: true });
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
    try {
      if (url.pathname === "/api/books") {
        if (!model) await ensureFresh();
        return sendJson(res, 200, model);
      }
      if (url.pathname === "/api/refresh" && req.method === "POST") {
        await ensureFresh();
        return sendJson(res, 200, model);
      }
      let pathname = decodeURIComponent(url.pathname);
      if (pathname === "/") pathname = "/index.html";
      const full = path.resolve(PUBLIC, pathname.replace(/^\/+/, ""));
      const relative = path.relative(PUBLIC, full);
      if (relative.startsWith("..") || path.isAbsolute(relative)) {
        return send(res, 403, "Forbidden");
      }
      if (!fs.existsSync(full) || !fs.statSync(full).isFile()) {
        return send(res, 404, "Not found");
      }
      const type = TYPES[path.extname(full)] || "application/octet-stream";
      send(res, 200, fs.readFileSync(full), type);
    } catch (error) {
      sendJson(res, 500, { error: error.message || "Could not load the books." });
    }
  });
  server.listen(PORT, "127.0.0.1", () => {
    console.log(`Lune Books is at http://127.0.0.1:${PORT}`);
  });
}

function publishSnapshot() {
  const snapshot = path.join(PUBLIC, "books.json");
  fs.mkdirSync(PUBLIC, { recursive: true });
  fs.copyFileSync(path.join(DATA, "books.json"), snapshot);
  console.log(`Wrote ${snapshot}`);
}

if (process.argv.includes("--export")) {
  refresh(true)
    .then(() => {
      publishSnapshot();
      process.exit(0);
    })
    .catch((error) => {
      console.error(error);
      process.exit(1);
    });
} else if (process.argv.includes("--check")) {
  loadSheets(false)
    .then(({ sheets }) => {
      const built = build(sheets, "cache");
      summarize(built);
      console.log("tracker check", built.tracker.rows.length);
      console.log("sample check", JSON.stringify(built.checks[0]));
      console.log(
        "week 9",
        JSON.stringify(
          built.kpis.map((kpi) => [kpi.id, kpi.byWeek[9], kpi.target])
        )
      );
      console.log("headlines", JSON.stringify(built.headlines));
      console.log("tie", JSON.stringify(built.cashTie[built.latestWeek]));
      console.log("team", built.team.map((person) => person.role).join(", "));
      process.exit(0);
    })
    .catch((error) => {
      console.error(error);
      process.exit(1);
    });
} else {
  ensureFresh().catch((error) => {
    console.error(error.message);
  });
  startServer();
}
