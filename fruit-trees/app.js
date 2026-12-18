// Fruit Tree Register: UI and storage. Data lives in this browser's IndexedDB.
"use strict";

// MONTHS, parseTreeForm, filterTrees etc. are globals from logic.js.
const h = escapeHtml;

const SOIL_SUGGESTIONS = ["Well-drained loam", "Sandy, free-draining", "Clay, improved", "Slightly acidic", "Neutral", "Alkaline", "Rich in organic matter"];
const FULL_SIZE = 1600; // longest side of stored photos, in pixels
const THUMB_SIZE = 360;

const app = document.getElementById("app");
const dialog = document.getElementById("dialog");
let db;
let objectUrls = [];
const listFilter = { query: "", month: 0 };

// ---------- IndexedDB ----------

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("fruit-tree-register", 1);
    req.onupgradeneeded = () => {
      const d = req.result;
      d.createObjectStore("trees", { keyPath: "id" });
      d.createObjectStore("plantings", { keyPath: "id" }).createIndex("treeId", "treeId");
      d.createObjectStore("photos", { keyPath: "id" }).createIndex("plantingId", "plantingId");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function asPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function getAll(store, index, key) {
  const s = db.transaction(store).objectStore(store);
  return asPromise(index ? s.index(index).getAll(key) : s.getAll());
}

function getOne(store, id) {
  return asPromise(db.transaction(store).objectStore(store).get(id));
}

// fn(tx) queues requests synchronously; resolves when the whole transaction commits.
function write(stores, fn) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, "readwrite");
    fn(tx);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("Save was cancelled"));
  });
}

const put = (store, record) => write([store], (tx) => tx.objectStore(store).put(record));

async function deletePlantings(plantingIds) {
  const photoIds = [];
  for (const pid of plantingIds) {
    const photos = await getAll("photos", "plantingId", pid);
    photoIds.push(...photos.map((p) => p.id));
  }
  await write(["plantings", "photos"], (tx) => {
    plantingIds.forEach((id) => tx.objectStore("plantings").delete(id));
    photoIds.forEach((id) => tx.objectStore("photos").delete(id));
  });
}

// ---------- helpers ----------

function url(blob) {
  const u = URL.createObjectURL(blob);
  objectUrls.push(u);
  return u;
}

function statusClass(status) {
  if (status === "Dead" || status === "Needs attention") return "bad";
  if (status === "Removed" || status === "Planned") return "grey";
  return "";
}

function formatDate(iso) {
  if (!iso) return "";
  const d = new Date(iso + "T00:00:00");
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

function todayIso() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function options(list, selected, blankLabel = "—") {
  return [`<option value="">${h(blankLabel)}</option>`]
    .concat(list.map((o) => `<option${o === selected ? " selected" : ""}>${h(o)}</option>`))
    .join("");
}

function field(label, name, value, extra = "") {
  return `<div class="field"><label for="f-${name}">${h(label)}</label>
    <input id="f-${name}" name="${name}" value="${h(value ?? "")}" ${extra}></div>`;
}

function selectField(label, name, list, selected) {
  return `<div class="field"><label for="f-${name}">${h(label)}</label>
    <select id="f-${name}" name="${name}">${options(list, selected)}</select></div>`;
}

function textareaField(label, name, value) {
  return `<div class="field"><label for="f-${name}">${h(label)}</label>
    <textarea id="f-${name}" name="${name}">${h(value ?? "")}</textarea></div>`;
}

// Latest photo per planting: Map plantingId -> photo
async function latestPhotos() {
  const map = new Map();
  for (const ph of await getAll("photos")) {
    const cur = map.get(ph.plantingId);
    if (!cur || (ph.takenAt || "") + ph.addedAt > (cur.takenAt || "") + cur.addedAt) map.set(ph.plantingId, ph);
  }
  return map;
}

function thumbStyle(photo) {
  return photo ? ` style="background-image:url('${url(photo.thumb)}')"` : "";
}

// ---------- dialog ----------

// Shows a form in the dialog. onSubmit(formData) may return a list of errors to keep it open.
function openForm(title, bodyHtml, onSubmit, { submitLabel = "Save", extraButtons = "" } = {}) {
  dialog.innerHTML = `<form method="dialog" novalidate>
      <h2>${h(title)}</h2>
      <ul class="form-errors" hidden></ul>
      ${bodyHtml}
      <div class="dialog-actions">${extraButtons}
        <button type="button" data-close>Cancel</button>
        <button type="submit" class="primary">${h(submitLabel)}</button>
      </div></form>`;
  const form = dialog.querySelector("form");
  const errorList = form.querySelector(".form-errors");
  form.querySelector("[data-close]").onclick = () => dialog.close();
  form.onsubmit = async (event) => {
    event.preventDefault();
    try {
      const errors = (await onSubmit(new FormData(form), form)) || [];
      if (errors.length) {
        errorList.innerHTML = errors.map((e) => `<li>${h(e)}</li>`).join("");
        errorList.hidden = false;
        dialog.scrollTop = 0;
        return;
      }
      dialog.close();
      render();
    } catch (err) {
      errorList.innerHTML = `<li>${h(err.message || err)}</li>`;
      errorList.hidden = false;
    }
  };
  dialog.showModal();
  return form;
}

function treeForm(tree = {}) {
  const months = MONTHS.map((m, i) => `<label><input type="checkbox" name="fruitingMonths" value="${i + 1}"
      ${(tree.fruitingMonths || []).includes(i + 1) ? "checked" : ""}> ${m}</label>`).join("");
  const body = `
    <div class="grid2">
      ${field("Common name *", "commonName", tree.commonName, 'required placeholder="e.g. Apple"')}
      ${field("Variety / cultivar", "variety", tree.variety, 'placeholder="e.g. Granny Smith"')}
    </div>
    ${field("Scientific name", "scientificName", tree.scientificName, 'placeholder="e.g. Malus domestica"')}
    <div class="grid2">
      ${field("Mature height (m)", "height", tree.height, 'inputmode="decimal"')}
      ${field("Mature width (m)", "width", tree.width, 'inputmode="decimal"')}
    </div>
    <div class="field"><span class="label">Fruiting months</span><div class="months">${months}</div></div>
    ${field("Soil", "soil", tree.soil, 'list="soil-list"')}
    <datalist id="soil-list">${SOIL_SUGGESTIONS.map((s) => `<option value="${h(s)}">`).join("")}</datalist>
    <div class="grid2">
      ${selectField("Light", "light", LIGHT_OPTIONS, tree.light)}
      ${selectField("Water", "water", WATER_OPTIONS, tree.water)}
      ${selectField("Frost tolerance", "frost", FROST_OPTIONS, tree.frost)}
      ${selectField("Pollination", "pollination", POLLINATION_OPTIONS, tree.pollination)}
    </div>
    ${field("Fertiliser", "fertiliser", tree.fertiliser, 'placeholder="e.g. Citrus food in spring and autumn"')}
    ${textareaField("Notes", "notes", tree.notes)}`;
  const isNew = !tree.id;
  openForm(isNew ? "Add a tree" : `Edit ${treeLabel(tree)}`, body, async (fd) => {
    const { value, errors } = parseTreeForm({ ...Object.fromEntries(fd), fruitingMonths: fd.getAll("fruitingMonths") });
    if (errors.length) return errors;
    const record = { ...tree, ...value, id: tree.id || newId(), updatedAt: new Date().toISOString() };
    if (isNew) record.createdAt = record.updatedAt;
    await put("trees", record);
    if (isNew) location.hash = `#/tree/${record.id}`;
  });
}

async function plantingForm(planting = {}) {
  const trees = filterTrees(await getAll("trees"));
  if (!trees.length) {
    alert("Add a tree first, then record where it is planted.");
    return;
  }
  const allPlantings = await getAll("plantings");
  const locations = [...new Set(allPlantings.map((p) => p.location))].sort();
  const treeOptions = trees.map((t) => `<option value="${h(t.id)}"${t.id === planting.treeId ? " selected" : ""}>${h(treeLabel(t))}</option>`).join("");
  const body = `
    <div class="field"><label for="f-treeId">Tree *</label>
      <select id="f-treeId" name="treeId"><option value="">— choose —</option>${treeOptions}</select></div>
    ${field("Location *", "location", planting.location, 'list="loc-list" placeholder="e.g. Front yard, north fence"')}
    <datalist id="loc-list">${locations.map((l) => `<option value="${h(l)}">`).join("")}</datalist>
    <div class="field"><label for="f-position">Position within location</label>
      <input id="f-position" name="position" value="${h(planting.position ?? "")}" placeholder="e.g. 1, 2, 3 or Row A-3">
      <div class="muted hint">Plantings at the same location are listed in this order.</div></div>
    <div class="grid2">
      ${field("Date planted", "datePlanted", planting.datePlanted, 'type="date"')}
      ${selectField("Status", "status", STATUS_OPTIONS, planting.status || "Growing")}
      ${field("Rootstock", "rootstock", planting.rootstock, 'placeholder="e.g. M26 dwarfing"')}
      ${field("Bought from", "source", planting.source)}
    </div>
    ${textareaField("Notes", "notes", planting.notes)}`;
  const isNew = !planting.id;
  const form = openForm(isNew ? "Add a planting" : "Edit planting", body, async (fd) => {
    const { value, errors } = parsePlantingForm(Object.fromEntries(fd), trees.map((t) => t.id));
    if (errors.length) return errors;
    const record = { ...planting, ...value, id: planting.id || newId(), updatedAt: new Date().toISOString() };
    if (isNew) record.createdAt = record.updatedAt;
    await put("plantings", record);
    if (isNew) location.hash = `#/planting/${record.id}`;
  });
  // For a new planting, fill in the next free position once a location is chosen.
  if (isNew) {
    const loc = form.querySelector("#f-location");
    const pos = form.querySelector("#f-position");
    let autoFilled = "";
    loc.addEventListener("change", () => {
      if (pos.value && pos.value !== autoFilled) return; // the person typed their own
      autoFilled = loc.value.trim() ? nextPosition(allPlantings, loc.value) : "";
      pos.value = autoFilled;
    });
  }
}

// ---------- photos ----------

function encode(bitmap, maxSide, quality) {
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not encode image"))), "image/jpeg", quality));
}

async function addPhotos(plantingId, files) {
  const failed = [];
  const records = [];
  for (const file of files) {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      const blob = await encode(bitmap, FULL_SIZE, 0.85);
      const thumb = await encode(bitmap, THUMB_SIZE, 0.8);
      bitmap.close?.();
      const taken = new Date(file.lastModified || Date.now());
      records.push({
        id: newId(), plantingId, blob, thumb, caption: "",
        takenAt: new Date(taken.getTime() - taken.getTimezoneOffset() * 60000).toISOString().slice(0, 10),
        addedAt: new Date().toISOString(),
      });
    } catch {
      failed.push(file.name);
    }
  }
  if (records.length) {
    await write(["photos"], (tx) => records.forEach((r) => tx.objectStore("photos").put(r)));
    navigator.storage?.persist?.(); // ask the browser not to clear our data under storage pressure
  }
  if (failed.length) alert(`Could not read: ${failed.join(", ")}.\nTry saving them as JPEG or PNG first.`);
  render();
}

function photoDialog(photo) {
  const body = `<img class="photo-full" src="${url(photo.blob)}" alt="">
    ${field("Caption", "caption", photo.caption, 'placeholder="e.g. First blossom"')}
    ${field("Date taken", "takenAt", photo.takenAt, 'type="date"')}`;
  const form = openForm("Photo", body, async (fd) => {
    await put("photos", { ...photo, caption: String(fd.get("caption")).trim(), takenAt: String(fd.get("takenAt")) || photo.takenAt });
  }, {
    extraButtons: `<button type="button" class="danger left" data-delete>Delete</button>
      <a class="button" download="photo-${h(photo.takenAt)}.jpg" href="${url(photo.blob)}">Download</a>`,
  });
  form.querySelector("[data-delete]").onclick = async () => {
    if (!confirm("Delete this photo?")) return;
    await write(["photos"], (tx) => tx.objectStore("photos").delete(photo.id));
    dialog.close();
    render();
  };
}

// ---------- views ----------

async function renderTrees() {
  app.innerHTML = `
    <div class="title-row"><h1>Trees</h1><div class="actions"><button class="primary" data-add>+ Add tree</button></div></div>
    <div class="toolbar">
      <input type="search" placeholder="Search common, variety or scientific name" value="${h(listFilter.query)}" aria-label="Search">
      <select aria-label="Fruiting month">
        <option value="0">Fruiting: any month</option>
        ${MONTHS.map((m, i) => `<option value="${i + 1}"${listFilter.month === i + 1 ? " selected" : ""}>Fruiting in ${m}${i === new Date().getMonth() ? " (now)" : ""}</option>`).join("")}
      </select>
    </div>
    <div id="tree-list"></div>`;
  app.querySelector("[data-add]").onclick = () => treeForm();

  const [trees, plantings, latest] = await Promise.all([getAll("trees"), getAll("plantings"), latestPhotos()]);
  const byTree = new Map();
  for (const p of plantings) {
    if (!byTree.has(p.treeId)) byTree.set(p.treeId, []);
    byTree.get(p.treeId).push(p);
  }
  const listEl = app.querySelector("#tree-list");
  const drawList = () => {
    const shown = filterTrees(trees, listFilter);
    if (!trees.length) {
      listEl.innerHTML = `<div class="panel"><p>No trees yet.</p><p class="muted">Start by adding a tree type (e.g. “Lemon ‘Eureka’”) with its growing needs, then record each place you have planted one and add photos.</p></div>`;
      return;
    }
    if (!shown.length) {
      listEl.innerHTML = `<p class="muted">No trees match.</p>`;
      return;
    }
    listEl.innerHTML = `<div class="cards">${shown.map((t) => {
      const ps = byTree.get(t.id) || [];
      const photo = ps.map((p) => latest.get(p.id)).filter(Boolean).sort((a, b) => (b.takenAt || "").localeCompare(a.takenAt || ""))[0];
      const months = formatMonths(t.fruitingMonths);
      return `<a class="card" href="#/tree/${h(t.id)}">
        <div class="thumb"${thumbStyle(photo)}>${photo ? "" : "🌳"}</div>
        <div class="body"><div class="name">${h(treeLabel(t))}</div>
          ${t.scientificName ? `<div class="sci">${h(t.scientificName)}</div>` : ""}
          <div class="meta">${ps.length} planting${ps.length === 1 ? "" : "s"}${months ? ` · fruits ${h(months)}` : ""}</div></div></a>`;
    }).join("")}</div>`;
  };
  drawList();
  app.querySelector("input[type=search]").oninput = (e) => { listFilter.query = e.target.value; drawList(); };
  app.querySelector("select").onchange = (e) => { listFilter.month = Number(e.target.value); drawList(); };
}

async function renderTree(id) {
  const tree = await getOne("trees", id);
  if (!tree) return notFound("tree");
  const [plantings, latest] = await Promise.all([getAll("plantings", "treeId", id), latestPhotos()]);
  plantings.sort((a, b) => a.location.localeCompare(b.location) || comparePositions(a, b));
  const size = [tree.height != null ? `${tree.height} m high` : "", tree.width != null ? `${tree.width} m wide` : ""].filter(Boolean).join(" × ");
  const rows = [
    ["Scientific name", tree.scientificName ? `<span class="sci">${h(tree.scientificName)}</span>` : ""],
    ["Mature size", h(size)],
    ["Fruiting", h(formatMonths(tree.fruitingMonths))],
    ["Soil", h(tree.soil)],
    ["Light", h(tree.light)],
    ["Water", h(tree.water)],
    ["Fertiliser", h(tree.fertiliser)],
    ["Frost tolerance", h(tree.frost)],
    ["Pollination", h(tree.pollination)],
  ].filter(([, v]) => v);

  app.innerHTML = `
    <div class="crumbs"><a href="#/trees">← All trees</a></div>
    <div class="title-row"><h1>${h(treeLabel(tree))}</h1>
      <div class="actions"><button data-edit>Edit</button><button class="danger" data-delete>Delete</button></div></div>
    <div class="panel">
      ${rows.length ? `<dl class="attrs">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl>` : `<p class="muted">No attributes recorded yet — use Edit to add them.</p>`}
      ${tree.notes ? `<h2>Notes</h2><div class="notes">${h(tree.notes)}</div>` : ""}
    </div>
    <div class="title-row"><h2>Planted at (${plantings.length})</h2>
      <div class="actions" style="margin-top:1.2rem"><button class="primary" data-add>+ Add planting</button></div></div>
    ${plantings.length ? `<div class="cards">${plantings.map((p) => plantingCard(p, latest.get(p.id), false)).join("")}</div>`
      : `<p class="muted">Not planted anywhere yet.</p>`}`;

  app.querySelector("[data-edit]").onclick = () => treeForm(tree);
  app.querySelector("[data-add]").onclick = () => plantingForm({ treeId: tree.id });
  app.querySelector("[data-delete]").onclick = async () => {
    const msg = plantings.length
      ? `Delete ${treeLabel(tree)} and its ${plantings.length} planting(s) and all their photos?`
      : `Delete ${treeLabel(tree)}?`;
    if (!confirm(msg)) return;
    await deletePlantings(plantings.map((p) => p.id));
    await write(["trees"], (tx) => tx.objectStore("trees").delete(tree.id));
    location.hash = "#/trees";
  };
}

function plantingCard(p, photo, showTree, tree) {
  const age = plantingAge(p.datePlanted);
  const pos = (p.position || "").trim();
  const title = showTree
    ? (pos ? `${/^\d+$/.test(pos) ? "#" + pos : pos} · ` : "") + treeLabel(tree)
    : placeLabel(p);
  return `<a class="card" href="#/planting/${h(p.id)}">
    <div class="thumb"${thumbStyle(photo)}>${photo ? "" : "📍"}</div>
    <div class="body"><div class="name">${h(title)}</div>
      <div class="meta">${p.datePlanted ? `Planted ${h(formatDate(p.datePlanted))}${age ? ` (${h(age)})` : ""}` : "Planting date not recorded"}</div>
      <span class="status ${statusClass(p.status)}">${h(p.status)}</span></div></a>`;
}

async function renderPlantings() {
  const [plantings, trees, latest] = await Promise.all([getAll("plantings"), getAll("trees"), latestPhotos()]);
  const treeById = new Map(trees.map((t) => [t.id, t]));
  const groups = new Map();
  for (const p of plantings) {
    if (!groups.has(p.location)) groups.set(p.location, []);
    groups.get(p.location).push(p);
  }
  const locations = [...groups.keys()].sort((a, b) => a.localeCompare(b));
  app.innerHTML = `
    <div class="title-row"><h1>Plantings by location</h1><div class="actions"><button class="primary" data-add>+ Add planting</button></div></div>
    ${locations.length ? "" : `<div class="panel"><p class="muted">No plantings yet. Add a tree first, then record where it is planted.</p></div>`}
    ${locations.map((loc) => {
      const ps = groups.get(loc).sort((a, b) => comparePositions(a, b) ||
        treeLabel(treeById.get(a.treeId)).localeCompare(treeLabel(treeById.get(b.treeId))));
      return `<h2>${h(loc)} <span class="muted">(${ps.length})</span></h2>
        <div class="cards">${ps.map((p) => plantingCard(p, latest.get(p.id), true, treeById.get(p.treeId))).join("")}</div>`;
    }).join("")}`;
  app.querySelector("[data-add]").onclick = () => plantingForm();
}

async function renderPlanting(id) {
  const planting = await getOne("plantings", id);
  if (!planting) return notFound("planting");
  const [tree, photos] = await Promise.all([getOne("trees", planting.treeId), getAll("photos", "plantingId", id)]);
  photos.sort((a, b) => (b.takenAt || "").localeCompare(a.takenAt || "") || b.addedAt.localeCompare(a.addedAt));
  const age = plantingAge(planting.datePlanted);
  const rows = [
    ["Location", h(planting.location)],
    ["Position", h(planting.position)],
    ["Status", `<span class="status ${statusClass(planting.status)}">${h(planting.status)}</span>`],
    ["Planted", planting.datePlanted ? h(formatDate(planting.datePlanted) + (age ? ` (${age})` : "")) : ""],
    ["Rootstock", h(planting.rootstock)],
    ["Bought from", h(planting.source)],
  ].filter(([, v]) => v);

  app.innerHTML = `
    <div class="crumbs"><a href="#/plantings">← All plantings</a> · <a href="#/tree/${h(planting.treeId)}">${h(treeLabel(tree))}</a></div>
    <div class="title-row"><div><h1>${h(treeLabel(tree))}</h1><div class="muted">at ${h(placeLabel(planting))}</div></div>
      <div class="actions"><button data-edit>Edit</button><button class="danger" data-delete>Delete</button></div></div>
    <div class="panel">
      <dl class="attrs">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl>
      ${planting.notes ? `<h2>Notes</h2><div class="notes">${h(planting.notes)}</div>` : ""}
    </div>
    <h2>Photos (${photos.length})</h2>
    <div class="dropzone">
      <label class="button primary" for="photo-input">+ Add photos</label>
      <input id="photo-input" type="file" accept="image/*" multiple hidden>
      <div class="muted" style="margin-top:0.4rem">or drop image files here</div>
    </div>
    <div class="gallery">${photos.map((ph) => `<button type="button" data-photo="${h(ph.id)}">
        <img src="${url(ph.thumb)}" alt="${h(ph.caption)}" loading="lazy">
        <div class="cap">${ph.caption ? `${h(ph.caption)}<br>` : ""}<span class="muted">${h(formatDate(ph.takenAt))}</span></div>
      </button>`).join("")}</div>`;

  app.querySelector("[data-edit]").onclick = () => plantingForm(planting);
  app.querySelector("[data-delete]").onclick = async () => {
    if (!confirm(`Delete this planting${photos.length ? ` and its ${photos.length} photo(s)` : ""}?`)) return;
    await deletePlantings([planting.id]);
    location.hash = `#/tree/${planting.treeId}`;
  };
  app.querySelector("#photo-input").onchange = (e) => addPhotos(id, [...e.target.files]);
  const zone = app.querySelector(".dropzone");
  zone.ondragover = (e) => { e.preventDefault(); zone.classList.add("over"); };
  zone.ondragleave = () => zone.classList.remove("over");
  zone.ondrop = (e) => {
    e.preventDefault();
    zone.classList.remove("over");
    addPhotos(id, [...e.dataTransfer.files].filter((f) => f.type.startsWith("image/")));
  };
  app.querySelectorAll("[data-photo]").forEach((btn) => {
    btn.onclick = () => photoDialog(photos.find((p) => p.id === btn.dataset.photo));
  });
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function renderBackup() {
  const [trees, plantings, photos] = await Promise.all([getAll("trees"), getAll("plantings"), getAll("photos")]);
  const estimate = await navigator.storage?.estimate?.().catch(() => null);
  const persisted = await navigator.storage?.persisted?.().catch(() => false);
  app.innerHTML = `
    <h1>Backup &amp; restore</h1>
    <div class="panel">
      <p>Your register is stored in <strong>this browser on this device</strong>: ${trees.length} trees, ${plantings.length} plantings, ${photos.length} photos${estimate ? ` (about ${(estimate.usage / 1048576).toFixed(1)} MB)` : ""}.
      ${persisted ? "" : `<br><span class="muted">The browser may clear this data if the device runs low on space, or if you clear site data — export a backup regularly.</span>`}</p>
      <p><button class="primary" data-export>Export backup file</button></p>
      <p class="muted">The backup is a single .json file holding everything, photos included. Keep a copy somewhere safe (e.g. cloud drive).</p>
    </div>
    <h2>Restore</h2>
    <div class="panel">
      <p>Restoring <strong>replaces everything</strong> currently in the register with the contents of the backup file.</p>
      <p><label class="button" for="import-input">Choose backup file…</label><input id="import-input" type="file" accept=".json,application/json" hidden></p>
      <p id="import-status" aria-live="polite"></p>
    </div>`;

  app.querySelector("[data-export]").onclick = async (e) => {
    e.target.disabled = true;
    e.target.textContent = "Preparing…";
    try {
      const data = {
        app: BACKUP_APP_ID, version: BACKUP_VERSION, exportedAt: new Date().toISOString(), trees, plantings,
        photos: await Promise.all(photos.map(async ({ blob, thumb, ...rest }) => ({
          ...rest, image: await blobToDataUrl(blob), thumb: await blobToDataUrl(thumb),
        }))),
      };
      const a = document.createElement("a");
      a.href = url(new Blob([JSON.stringify(data)], { type: "application/json" }));
      a.download = `fruit-trees-backup-${todayIso()}.json`;
      a.click();
    } finally {
      e.target.disabled = false;
      e.target.textContent = "Export backup file";
    }
  };

  app.querySelector("#import-input").onchange = async (e) => {
    const status = app.querySelector("#import-status");
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    let data;
    try {
      data = JSON.parse(await file.text());
    } catch {
      status.innerHTML = `<span class="error">That file is not valid JSON.</span>`;
      return;
    }
    const errors = validateBackup(data);
    if (errors.length) {
      status.innerHTML = `<span class="error">Can't restore this file:</span><br>${errors.map(h).join("<br>")}`;
      return;
    }
    if (!confirm(`Replace the current register with this backup (${data.trees.length} trees, ${data.plantings.length} plantings, ${data.photos.length} photos)?`)) return;
    const photoRecords = data.photos.map(({ image, thumb, ...rest }) => ({
      ...rest, blob: dataUrlToBlob(image), thumb: dataUrlToBlob(typeof thumb === "string" && thumb.startsWith("data:") ? thumb : image),
    }));
    await write(["trees", "plantings", "photos"], (tx) => {
      for (const s of ["trees", "plantings", "photos"]) tx.objectStore(s).clear();
      data.trees.forEach((t) => tx.objectStore("trees").put(t));
      data.plantings.forEach((p) => tx.objectStore("plantings").put(p));
      photoRecords.forEach((p) => tx.objectStore("photos").put(p));
    });
    await renderBackup();
    app.querySelector("#import-status").textContent = "Backup restored.";
  };
}

function notFound(kind) {
  app.innerHTML = `<p>That ${kind} no longer exists. <a href="#/trees">Back to trees</a></p>`;
}

// ---------- routing ----------

async function render() {
  objectUrls.forEach((u) => URL.revokeObjectURL(u));
  objectUrls = [];
  const [route, id] = location.hash.replace(/^#\/?/, "").split("/");
  const section = { tree: "trees", planting: "plantings" }[route] || route || "trees";
  document.querySelectorAll("[data-nav]").forEach((a) => a.classList.toggle("active", a.dataset.nav === section));
  try {
    if (route === "tree") await renderTree(decodeURIComponent(id || ""));
    else if (route === "planting") await renderPlanting(decodeURIComponent(id || ""));
    else if (route === "plantings") await renderPlantings();
    else if (route === "backup") await renderBackup();
    else await renderTrees();
  } catch (err) {
    console.error(err);
    app.innerHTML = `<p class="error">Something went wrong: ${h(err.message || err)}</p>`;
  }
}

window.addEventListener("hashchange", () => { window.scrollTo(0, 0); render(); });

openDb()
  .then((d) => { db = d; render(); })
  .catch((err) => {
    app.innerHTML = `<p class="error">This browser could not open local storage (${h(err.message || err)}). Try another browser, or serve the folder over http (see README).</p>`;
  });
