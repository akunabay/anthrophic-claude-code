const test = require("node:test");
const assert = require("node:assert");
const L = require("./logic.js");

test("formatMonths: empty, single, all year", () => {
  assert.strictEqual(L.formatMonths([]), "");
  assert.strictEqual(L.formatMonths([3]), "Mar");
  assert.strictEqual(L.formatMonths([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]), "All year");
});

test("formatMonths: ranges, gaps and wrap past December", () => {
  assert.strictEqual(L.formatMonths([1, 2, 3]), "Jan–Mar");
  assert.strictEqual(L.formatMonths([6, 12, 1, 2]), "Jun, Dec–Feb");
  assert.strictEqual(L.formatMonths([11, 12, 1]), "Nov–Jan");
  assert.strictEqual(L.formatMonths([2, 4, 4, "5", 13, 0]), "Feb, Apr–May");
});

test("parseTreeForm: cleans values", () => {
  const { value, errors } = L.parseTreeForm({
    commonName: "  Mango ",
    scientificName: "Mangifera indica",
    height: "4,5",
    width: "",
    fruitingMonths: ["1", "12", "x"],
    light: "Full sun",
    water: "Lots",
  });
  assert.deepStrictEqual(errors, []);
  assert.strictEqual(value.commonName, "Mango");
  assert.strictEqual(value.height, 4.5);
  assert.strictEqual(value.width, null);
  assert.deepStrictEqual(value.fruitingMonths, [1, 12]);
  assert.strictEqual(value.light, "Full sun");
  assert.strictEqual(value.water, "");
});

test("parseTreeForm: reports missing name and bad sizes", () => {
  const { errors } = L.parseTreeForm({ commonName: " ", height: "-1", width: "tall" });
  assert.strictEqual(errors.length, 3);
});

test("parsePlantingForm: requires a known tree and a location", () => {
  assert.strictEqual(L.parsePlantingForm({ treeId: "a", location: "Back yard" }, ["a"]).errors.length, 0);
  assert.strictEqual(L.parsePlantingForm({ treeId: "zz", location: "" }, ["a"]).errors.length, 2);
  assert.strictEqual(L.parsePlantingForm({ treeId: "a", location: "x", datePlanted: "2024-02-30" }, ["a"]).errors.length, 1);
  assert.strictEqual(L.parsePlantingForm({ treeId: "a", location: "x" }, ["a"]).value.status, "Growing");
});

test("filterTrees: search, month and sort", () => {
  const trees = [
    { commonName: "Lemon", variety: "Meyer", scientificName: "Citrus × meyeri", fruitingMonths: [6, 7] },
    { commonName: "apple", variety: "Pink Lady", scientificName: "Malus domestica", fruitingMonths: [4] },
    { commonName: "Apple", variety: "Granny Smith", scientificName: "Malus domestica", fruitingMonths: [3, 4] },
  ];
  assert.deepStrictEqual(L.filterTrees(trees).map((t) => t.variety), ["Granny Smith", "Pink Lady", "Meyer"]);
  assert.deepStrictEqual(L.filterTrees(trees, { query: "malus", month: 3 }).map((t) => t.variety), ["Granny Smith"]);
  assert.deepStrictEqual(L.filterTrees(trees, { query: "meyer" }).map((t) => t.commonName), ["Lemon"]);
});

test("plantingAge", () => {
  const today = new Date(2026, 11, 16); // 16 Dec 2026
  assert.strictEqual(L.plantingAge("2024-09-01", today), "2 yrs 3 mths");
  assert.strictEqual(L.plantingAge("2025-12-16", today), "1 yr");
  assert.strictEqual(L.plantingAge("2026-12-01", today), "under 1 mth");
  assert.strictEqual(L.plantingAge("2027-01-01", today), "not yet planted");
  assert.strictEqual(L.plantingAge("", today), "");
});

test("escapeHtml", () => {
  assert.strictEqual(L.escapeHtml(`<a href="x">'&'</a>`), "&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;");
});

test("dataUrlToBlob", async () => {
  const blob = L.dataUrlToBlob("data:image/png;base64,aGVsbG8=");
  assert.strictEqual(blob.type, "image/png");
  assert.strictEqual(await blob.text(), "hello");
});

test("validateBackup", () => {
  const good = {
    app: "fruit-tree-register",
    version: 1,
    trees: [{ id: "t1", commonName: "Fig" }],
    plantings: [{ id: "p1", treeId: "t1" }],
    photos: [{ id: "ph1", plantingId: "p1", image: "data:image/jpeg;base64,AA==" }],
  };
  assert.deepStrictEqual(L.validateBackup(good), []);
  assert.ok(L.validateBackup({}).length > 0);
  const broken = { ...good, plantings: [{ id: "p1", treeId: "nope" }] };
  assert.deepStrictEqual(L.validateBackup(broken), ["Planting p1 refers to a missing tree."]);
});

test("parsePlantingForm keeps position", () => {
  assert.strictEqual(L.parsePlantingForm({ treeId: "a", location: "x", position: " 3 " }, ["a"]).value.position, "3");
});

test("comparePositions: natural order, blanks last", () => {
  const ps = [{ position: "10" }, { position: "" }, { position: "2" }, { position: "Row B-1" }, { position: "Row A-12" }, { position: "Row A-3" }];
  assert.deepStrictEqual(ps.sort(L.comparePositions).map((p) => p.position), ["2", "10", "Row A-3", "Row A-12", "Row B-1", ""]);
});

test("nextPosition", () => {
  const ps = [
    { location: "Back yard", position: "1" },
    { location: "back yard ", position: "4" },
    { location: "Orchard", position: "Row A-1" },
    { location: "Side", position: "" },
  ];
  assert.strictEqual(L.nextPosition(ps, "Back yard"), "5");
  assert.strictEqual(L.nextPosition(ps, "New bed"), "1");
  assert.strictEqual(L.nextPosition(ps, "Side"), "1");
  assert.strictEqual(L.nextPosition(ps, "Orchard"), "");
});

test("placeLabel", () => {
  assert.strictEqual(L.placeLabel({ location: "Back yard", position: "3" }), "Back yard · #3");
  assert.strictEqual(L.placeLabel({ location: "Orchard", position: "Row A-3" }), "Orchard · Row A-3");
  assert.strictEqual(L.placeLabel({ location: "Side" }), "Side");
});
