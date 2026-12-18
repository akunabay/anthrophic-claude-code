// Pure data logic for the Fruit Tree Register (no DOM, no storage).
// Loaded as a plain <script> in the browser and with require() in tests.

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const LIGHT_OPTIONS = ["Full sun", "Part shade", "Full shade"];
const WATER_OPTIONS = ["Low", "Moderate", "High"];
const FROST_OPTIONS = ["Tender", "Moderately hardy", "Hardy"];
const POLLINATION_OPTIONS = ["Self-fertile", "Partly self-fertile", "Needs a pollinator"];
const STATUS_OPTIONS = ["Growing", "Needs attention", "Planned", "Dead", "Removed"];
const BACKUP_APP_ID = "fruit-tree-register";
const BACKUP_VERSION = 1;

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function newId() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

function cleanMonths(months) {
  const set = new Set();
  for (const m of months || []) {
    const n = Number(m);
    if (Number.isInteger(n) && n >= 1 && n <= 12) set.add(n);
  }
  return [...set].sort((a, b) => a - b);
}

// [12, 1, 2, 6] -> "Jun, Dec–Feb". Ranges wrap around the end of the year.
function formatMonths(months) {
  const list = cleanMonths(months);
  if (list.length === 0) return "";
  if (list.length === 12) return "All year";
  const set = new Set(list);
  const prev = (m) => (m === 1 ? 12 : m - 1);
  const next = (m) => (m === 12 ? 1 : m + 1);
  const parts = [];
  for (const start of list) {
    if (set.has(prev(start))) continue;
    let end = start;
    while (set.has(next(end))) end = next(end);
    parts.push(start === end ? MONTHS[start - 1] : `${MONTHS[start - 1]}–${MONTHS[end - 1]}`);
  }
  return parts.join(", ");
}

function trimText(value) {
  return String(value ?? "").trim();
}

// "" -> null; "2,5" -> 2.5; invalid or negative -> NaN
function parseMetres(value) {
  const text = trimText(value).replace(",", ".");
  if (text === "") return null;
  const n = Number(text);
  return Number.isFinite(n) && n >= 0 ? n : NaN;
}

function pick(value, options) {
  const text = trimText(value);
  return options.includes(text) ? text : "";
}

function isValidDate(text) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const d = new Date(text + "T00:00:00Z");
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === text;
}

// Turns raw form values into a tree record. Returns { value, errors }.
function parseTreeForm(raw) {
  const errors = [];
  const value = {
    commonName: trimText(raw.commonName),
    variety: trimText(raw.variety),
    scientificName: trimText(raw.scientificName),
    height: parseMetres(raw.height),
    width: parseMetres(raw.width),
    fruitingMonths: cleanMonths(raw.fruitingMonths),
    soil: trimText(raw.soil),
    light: pick(raw.light, LIGHT_OPTIONS),
    water: pick(raw.water, WATER_OPTIONS),
    fertiliser: trimText(raw.fertiliser),
    frost: pick(raw.frost, FROST_OPTIONS),
    pollination: pick(raw.pollination, POLLINATION_OPTIONS),
    notes: trimText(raw.notes),
  };
  if (!value.commonName) errors.push("Common name is required.");
  if (Number.isNaN(value.height)) errors.push("Height must be a number of metres, 0 or more.");
  if (Number.isNaN(value.width)) errors.push("Width must be a number of metres, 0 or more.");
  return { value, errors };
}

// Turns raw form values into a planting record. Returns { value, errors }.
function parsePlantingForm(raw, treeIds) {
  const errors = [];
  const value = {
    treeId: trimText(raw.treeId),
    location: trimText(raw.location),
    position: trimText(raw.position),
    datePlanted: trimText(raw.datePlanted),
    rootstock: trimText(raw.rootstock),
    source: trimText(raw.source),
    status: pick(raw.status, STATUS_OPTIONS) || "Growing",
    notes: trimText(raw.notes),
  };
  if (!value.treeId || !treeIds.includes(value.treeId)) errors.push("Choose which tree this is.");
  if (!value.location) errors.push("Location is required.");
  if (value.datePlanted && !isValidDate(value.datePlanted)) errors.push("Date planted is not a valid date.");
  return { value, errors };
}

function treeLabel(tree) {
  if (!tree) return "Unknown tree";
  return tree.variety ? `${tree.commonName} ‘${tree.variety}’` : tree.commonName;
}

function compareTrees(a, b) {
  return (
    a.commonName.localeCompare(b.commonName, undefined, { sensitivity: "base" }) ||
    (a.variety || "").localeCompare(b.variety || "", undefined, { sensitivity: "base" })
  );
}

const naturalCompare = (a, b) =>
  String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" });

// Order of plantings within one location: by position ("2" before "10"), blank positions last.
function comparePositions(a, b) {
  const pa = trimText(a.position);
  const pb = trimText(b.position);
  if (pa && !pb) return -1;
  if (!pa && pb) return 1;
  return naturalCompare(pa, pb);
}

// Suggested position for a new planting at `location`: one more than the highest
// whole-number position already there ("1" if none), or "" if positions there aren't numbers.
function nextPosition(plantings, location) {
  const here = plantings.filter((p) => trimText(p.location).toLowerCase() === trimText(location).toLowerCase());
  const positions = here.map((p) => trimText(p.position)).filter(Boolean);
  if (!positions.every((x) => /^\d+$/.test(x))) return "";
  return String(Math.max(0, ...positions.map(Number)) + 1);
}

// "Back yard · #3" (or just "Back yard" with no position)
function placeLabel(planting) {
  const pos = trimText(planting.position);
  if (!pos) return planting.location;
  return `${planting.location} · ${/^\d+$/.test(pos) ? "#" + pos : pos}`;
}

// filter: { query: string, month: 0 (any) or 1–12 }
function filterTrees(trees, filter = {}) {
  const query = trimText(filter.query).toLowerCase();
  const month = Number(filter.month) || 0;
  return trees
    .filter((t) => {
      if (month && !(t.fruitingMonths || []).includes(month)) return false;
      if (!query) return true;
      return [t.commonName, t.variety, t.scientificName].some((s) => (s || "").toLowerCase().includes(query));
    })
    .sort(compareTrees);
}

// Age from a YYYY-MM-DD planting date to `today` (a Date), e.g. "2 yrs 3 mths".
function plantingAge(datePlanted, today = new Date()) {
  if (!isValidDate(datePlanted || "")) return "";
  const [y, m, d] = datePlanted.split("-").map(Number);
  let months = (today.getFullYear() - y) * 12 + (today.getMonth() + 1 - m);
  if (today.getDate() < d) months -= 1;
  if (months < 0) return "not yet planted";
  const years = Math.floor(months / 12);
  const rest = months % 12;
  if (years === 0 && rest === 0) return "under 1 mth";
  const parts = [];
  if (years) parts.push(`${years} yr${years === 1 ? "" : "s"}`);
  if (rest) parts.push(`${rest} mth${rest === 1 ? "" : "s"}`);
  return parts.join(" ");
}

function dataUrlToBlob(dataUrl) {
  const match = /^data:([^;,]+)(;base64)?,(.*)$/s.exec(dataUrl);
  if (!match) throw new Error("Not a data URL");
  const [, type, isBase64, data] = match;
  const binary = isBase64 ? atob(data) : decodeURIComponent(data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type });
}

// Checks a parsed backup file before it replaces the database. Returns a list of problems.
function validateBackup(data) {
  const errors = [];
  if (!data || typeof data !== "object") return ["The file is not a backup from this app."];
  if (data.app !== BACKUP_APP_ID) return ["The file is not a backup from this app."];
  if (data.version !== BACKUP_VERSION) return [`Unsupported backup version: ${data.version}.`];
  for (const key of ["trees", "plantings", "photos"]) {
    if (!Array.isArray(data[key])) errors.push(`The backup has no ${key} list.`);
  }
  if (errors.length) return errors;

  const seen = new Set();
  const checkId = (item, kind) => {
    if (!item || typeof item.id !== "string" || !item.id) {
      errors.push(`A ${kind} has no id.`);
      return false;
    }
    if (seen.has(item.id)) errors.push(`Duplicate id ${item.id}.`);
    seen.add(item.id);
    return true;
  };
  const treeIds = new Set();
  for (const t of data.trees) {
    if (!checkId(t, "tree")) continue;
    treeIds.add(t.id);
    if (!trimText(t.commonName)) errors.push(`Tree ${t.id} has no common name.`);
  }
  const plantingIds = new Set();
  for (const p of data.plantings) {
    if (!checkId(p, "planting")) continue;
    plantingIds.add(p.id);
    if (!treeIds.has(p.treeId)) errors.push(`Planting ${p.id} refers to a missing tree.`);
  }
  for (const ph of data.photos) {
    if (!checkId(ph, "photo")) continue;
    if (!plantingIds.has(ph.plantingId)) errors.push(`Photo ${ph.id} refers to a missing planting.`);
    if (typeof ph.image !== "string" || !ph.image.startsWith("data:image/")) errors.push(`Photo ${ph.id} has no image.`);
  }
  return errors.slice(0, 20);
}

const FruitLogic = {
  MONTHS,
  LIGHT_OPTIONS,
  WATER_OPTIONS,
  FROST_OPTIONS,
  POLLINATION_OPTIONS,
  STATUS_OPTIONS,
  BACKUP_APP_ID,
  BACKUP_VERSION,
  escapeHtml,
  newId,
  cleanMonths,
  formatMonths,
  parseTreeForm,
  parsePlantingForm,
  isValidDate,
  treeLabel,
  filterTrees,
  comparePositions,
  nextPosition,
  placeLabel,
  plantingAge,
  dataUrlToBlob,
  validateBackup,
};

if (typeof module !== "undefined") {
  module.exports = FruitLogic;
}
