# Celsius to Fahrenheit Converter

A tiny web app: enter a temperature in degrees Celsius and it shows the
equivalent in Fahrenheit, using `°F = °C × 9/5 + 32`.

## Use it

Open `index.html` in any web browser. No install or build step needed.

## Run the tests

```sh
node --test
```

---

# Fruit Tree Register (`fruit-trees/`)

A small app for keeping a record of your fruit tree plantings, with photos.

- **Trees**: one entry per kind of tree, with common name, variety/cultivar,
  scientific name, mature height and width, fruiting months, soil, light,
  water, fertiliser, frost tolerance, pollination and notes. Search by name
  and filter by fruiting month.
- **Plantings**: each individual tree in the ground. The same kind of tree can
  be planted at many locations. Each planting has a location, a position
  within that location (e.g. `1`, `2`, `3` or `Row A-3`; plantings at a
  location are listed in this order, and the next number is filled in for
  you), date planted
  (age is shown), status, rootstock, where it was bought and notes.
- **Photos**: add photos to each planting (camera, file picker or drag and
  drop), with a caption and date. Photos are resized to 1600 px to save space.
- **Backup**: export everything, photos included, to a single `.json` file,
  and restore from it.

## Use it

Open `fruit-trees/index.html` in a web browser. No install or build step needed.

Data is saved in that browser on that device (IndexedDB). It is not synced
between devices, and clearing the browser's site data deletes it, so use
**Backup → Export** regularly. You can move the register to another device by
restoring the backup file there.

If your browser won't save data for a page opened from disk, serve the folder
instead, e.g. `cd fruit-trees && python3 -m http.server` and open
http://localhost:8000.
