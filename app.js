"use strict";

const data = window.GEOBATH;
const byId = id => document.getElementById(id);
const seasons = ["spring", "summer", "fall", "winter"];
const title = value => value[0].toUpperCase() + value.slice(1);
const years = ["2020", "2021"];
const seasonOf = date => {
  const month = Number(date.slice(5, 7));
  return month < 3 || month === 12 ? "winter" : seasons[Math.floor((month - 3) / 3)];
};
const option = (select, value, label = value) => select.add(new Option(label, value));
const field = id => byId(id).value;
const fmt = value => value == null ? "Unavailable" : value.toFixed(2) + " m";
let areaIndex = 2;
const area = () => data.areas[areaIndex];
const scene = () => data.scenes.find(item => item.id === field("scene"));
const predictionGrid = selected => selected &&
  (window.GEOBATH_NEURAL_MAPS?.[selected.id]?.[field("model")] ?? selected.depth);
let point, fallback, currentRows = [];

function selectInitialPoint() {
  const a = area();
  for (let row = Math.floor(data.height / 2); row < data.height; row++) {
    for (let col = a.start; col < a.end; col++) {
      if (data.reference[row][col] != null && scene()?.depth[row][col] != null) {
        point = {row, col}; return;
      }
    }
  }
  for (let row = 0; row < data.height; row++) {
    for (let col = a.start; col < a.end; col++) {
      if (data.reference[row][col] != null) { point = {row, col}; return; }
    }
  }
  point = {row: 0, col: a.start};
}

function updateImages() {
  const choices = data.scenes.filter(item => item.counts[areaIndex] >= 100);
  const matching = choices.filter(item => item.date.startsWith(field("year")) &&
    item.season === field("season")).sort((a, b) => a.date.localeCompare(b.date));
  const select = byId("scene");
  const previous = select.value;
  select.replaceChildren();
  for (const item of matching) option(select, item.id, item.date);
  if (!matching.length) option(select, "", "No usable image");
  if (matching.length) {
    const best = matching.reduce((a, b) => a.counts[areaIndex] >= b.counts[areaIndex] ? a : b);
    select.value = matching.some(item => item.id === previous) ? previous : best.id;
  }
  select.disabled = !matching.length;
  byId("layer").disabled = !matching.length;
  const order = {winter: 0, spring: 1, summer: 2, fall: 3};
  const key = (year, season) => Number(year) * 4 + order[season];
  const requested = key(field("year"), field("season"));
  fallback = choices.sort((a, b) => Math.abs(key(a.date.slice(0, 4), a.season) - requested) -
    Math.abs(key(b.date.slice(0, 4), b.season) - requested) || a.date.localeCompare(b.date))[0];
  byId("nearest").hidden = Boolean(matching.length || !fallback);
  if (fallback) byId("nearest").textContent = "View " + title(fallback.season) + " " + fallback.date.slice(0, 4);
  selectInitialPoint();
  drawMaps();
}

function color(value, difference) {
  if (value == null) return [39, 52, 60];
  if (difference) {
    const t = Math.min(Math.abs(value) / 4, 1);
    const target = value < 0 ? [30, 130, 240] : [243, 105, 63];
    return target.map(channel => Math.round(235 + (channel - 235) * t));
  }
  const t = Math.min(value / 8, 1);
  return [Math.round(104 - 91 * t), Math.round(227 - 176 * t), Math.round(218 - 88 * t)];
}

function drawMap(canvas, layer, difference) {
  const a = area();
  const ctx = canvas.getContext("2d");
  canvas.width = data.width;
  canvas.height = data.height;
  const pixels = ctx.createImageData(canvas.width, canvas.height);
  for (let row = 0; row < data.height; row++) {
    for (let col = 0; col < data.width; col++) {
      const value = layer?.[row][col];
      const reference = data.reference[row][col];
      const pixel = difference ? value == null || reference == null ? null : value - reference : value;
      const offset = (row * canvas.width + col) * 4;
      const rgb = color(pixel, difference);
      pixels.data.set([...(col >= a.start && col < a.end ? rgb : rgb.map(v => v * 0.40)), 255], offset);
    }
  }
  ctx.putImageData(pixels, 0, 0);
  const x = point.col + 0.5, y = point.row + 0.5;
  ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.1;
  ctx.strokeRect(a.start + 0.5, 0.5, a.end - a.start - 1, data.height - 1);
  ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.stroke();
}

function drawMaps() {
  const selected = scene(), difference = field("layer") === "error";
  byId("image-note").textContent = selected
    ? "Area " + (areaIndex + 1) + " · Sentinel-2 captured " + selected.date + ". Click either map to compare the same point."
    : "No usable satellite image for " + title(field("season")) + " " + field("year") +
      " in this area. Reference depth is still available.";
  byId("right-title").textContent = difference ? "Difference from survey" : "Satellite depth estimate";
  byId("right-subtitle").textContent = selected ? (field("model") || data.report.selected) +
    " · Sentinel-2 · " + selected.date : "No image for this selection";
  drawMap(byId("reference"), data.reference, false);
  const estimates = predictionGrid(selected);
  drawMap(byId("prediction"), estimates, difference);
  const [west, south, east, north] = data.bounds;
  const lon = west + (point.col + 0.5) * (east - west) / data.width;
  const lat = north - (point.row + 0.5) * (north - south) / data.height;
  const reference = data.reference[point.row][point.col], estimate = estimates?.[point.row][point.col];
  byId("point").textContent = lat.toFixed(4) + "° N, " + Math.abs(lon).toFixed(4) + "° W";
  byId("survey-value").textContent = fmt(reference);
  byId("estimate-value").textContent = fmt(estimate);
  byId("error-value").textContent = reference == null || estimate == null ? "Unavailable" : fmt(estimate - reference);
  byId("legend").textContent = difference
    ? "Left: light teal is shallow, deep blue is 8 m or more. Right: blue is shallower, orange is deeper. Grey indicates no data."
    : "Light teal is shallow. Deep blue is 8 m or more. Grey indicates no data. North is up.";
}

function svg(name, attributes, label) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const [key, value] of Object.entries(attributes)) el.setAttribute(key, value);
  if (label != null) el.textContent = label;
  return el;
}

function renderHistory() {
  currentRows = data.observations.filter(row => row.station === field("station") &&
    row.date.startsWith(field("obs-year")) && (field("obs-season") === "all" ||
    seasonOf(row.date) === field("obs-season")));
  const chart = byId("chart"), tbody = byId("measurements");
  chart.replaceChildren(); tbody.replaceChildren();
  chart.hidden = byId("export").disabled = currentRows.length === 0;
  if (!currentRows.length) {
    byId("history-note").textContent = "No surface measurements for this station and period.";
    return;
  }
  const sorted = currentRows.map(row => row.value).sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const median = (sorted[middle] + sorted[Math.floor((sorted.length - 1) / 2)]) / 2;
  byId("history-note").textContent = currentRows.length + " measurements · Median " + median.toFixed(2) + " NTU";
  const yMax = Math.max(1, ...sorted);
  const time = date => Date.parse(date + "T00:00:00Z");
  const y = field("obs-year"), selectedSeason = field("obs-season");
  const limits = {all:["01-01","12-31"],spring:["03-01","05-31"],
    summer:["06-01","08-31"],fall:["09-01","11-30"],winter:["01-01","12-31"]};
  const [from, to] = limits[selectedSeason].map(md => time(y + "-" + md));
  const x = day => 65 + 805 * (day - from) / (to - from);
  for (let i = 0; i <= 4; i++) {
    const v = i * yMax / 4, py = 207 - i * 45;
    chart.append(svg("line",{x1:65,x2:870,y1:py,y2:py,stroke:"#345064"}),
      svg("text",{x:55,y:py+4,fill:"#abc3d1","text-anchor":"end","font-size":12},v.toFixed(1)));
    const t = from + (to - from) * i / 4;
    chart.append(svg("text",{x:x(t),y:229,fill:"#abc3d1","text-anchor":"middle","font-size":12},
      new Date(t).toISOString().slice(5,10)));
  }
  chart.append(svg("text",{x:20,y:19,fill:"#abc3d1","font-size":12},"NTU"));
  for (const row of currentRows) {
    const dot = svg("circle",{cx:x(time(row.date)),cy:207 - 180 * row.value / yMax,r:4,fill:"#68e1e4"});
    dot.append(svg("title",{},row.date + " · " + row.value + " NTU"));
    chart.append(dot);
    const tr = tbody.insertRow();
    tr.insertCell().textContent = row.date;
    tr.insertCell().textContent = row.value.toFixed(2);
  }
}

function renderScores() {
  const report = data.report;
  byId("model-note").textContent = report.status === "evaluated"
    ? "Eastern study area, 2021. Every model was compared with NOAA depth on the same eligible pixels."
    : "No satellite model results are available for this build.";
  if (!report.test) return;
  const selected = report.test[report.selected];
  const formatMetric = (value, unit = "") => Number.isFinite(value) ? value.toFixed(2) + unit : "Unavailable";
  const cards = [
    ["MAE", formatMetric(selected.mae, " m")],
    ["RMSE", formatMetric(selected.rmse, " m")],
    ["R²", formatMetric(selected.r2)],
  ];
  for (const [label, value] of cards) {
    const card = document.createElement("div");
    const heading = document.createElement("strong");
    const metric = document.createElement("p");
    heading.textContent = label;
    metric.textContent = value;
    card.append(heading, metric);
    byId("performance-summary").append(card);
  }
  const direction = selected.bias < 0 ? "too shallow" : selected.bias > 0 ? "too deep" : "unbiased on average";
  byId("performance-context").textContent = "The dashboard uses " + report.selected +
    ", chosen on separate validation data. Its estimates were " + direction +
    " on this benchmark. We scored " + report.test_coverage_pct.toFixed(1) +
    "% of eligible shallow reference pixels across the test dates.";
  const table = document.createElement("table");
  const header = table.createTHead().insertRow();
  for (const label of ["Model", "MAE (m) ↓", "RMSE (m) ↓", "R² ↑"]) {
    const th = document.createElement("th"); th.textContent = label; header.append(th);
  }
  const body = table.createTBody();
  const barMax = Math.max(1, ...Object.values(report.test).map(score => score.mae));
  for (const [name, score] of Object.entries(report.test)) {
    const tr = body.insertRow();
    tr.insertCell().textContent = name + (name === report.selected ? " · In dashboard" : "");
    const error = tr.insertCell();
    error.textContent = score.mae.toFixed(2);
    const bar = document.createElement("meter");
    bar.min = 0;
    bar.max = barMax;
    bar.value = score.mae;
    bar.setAttribute("aria-hidden", "true");
    error.append(bar);
    tr.insertCell().textContent = formatMetric(score.rmse);
    tr.insertCell().textContent = formatMetric(score.r2);
  }
  byId("scores").append(table);
}

function renderNeuralScores() {
  const report = window.GEOBATH_NEURAL;
  if (!report) return;
  const count = report.test[report.selected].pixel_observations;
  byId("neural-note").textContent = report.split + " Both models were scored on " +
    count.toLocaleString("en-US") + " pixel observations. Lower MAE and RMSE are better. Higher R² is better.";
  const table = document.createElement("table");
  const header = table.createTHead().insertRow();
  for (const label of ["Model", "Validation MAE (m)", "Test MAE (m)", "Test RMSE (m)", "Test R²"]) {
    const th = document.createElement("th");
    th.textContent = label;
    header.append(th);
  }
  const body = table.createTBody();
  for (const [name, score] of Object.entries(report.test)) {
    const row = body.insertRow();
    row.insertCell().textContent = name + (name === report.selected ? " · Best validation" : "");
    for (const value of [report.validation[name].mae, score.mae, score.rmse, score.r2]) {
      row.insertCell().textContent = Number.isFinite(value) ? value.toFixed(3) : "Unavailable";
    }
  }
  byId("neural-scores").append(table);
}

const overview = byId("overview");
const overviewCtx = overview.getContext("2d");
const region = window.GEOBATH_OVERVIEW;
const [mapWest, mapSouth, mapEast, mapNorth] = region.bounds;
const [studyWest, studySouth, studyEast, studyNorth] = data.bounds;
const mapX = lon => (lon - mapWest) / (mapEast - mapWest) * overview.width;
const mapY = lat => (mapNorth - lat) / (mapNorth - mapSouth) * overview.height;
const zones = data.areas.map(a => ({
  left: mapX(studyWest + (studyEast - studyWest) * a.start / data.width),
  right: mapX(studyWest + (studyEast - studyWest) * a.end / data.width),
  top: mapY(studyNorth), bottom: mapY(studySouth),
}));
const base = overviewCtx.createImageData(overview.width, overview.height);
for (let i = 0; i < region.depth.length; i++) {
  const depth = region.depth[i];
  base.data.set([...(depth == null ? [45, 54, 53] : color(Math.min(depth / 2, 8), false)), 255], i * 4);
}

function selectArea(index) {
  areaIndex = index;
  overviewCtx.putImageData(base, 0, 0);
  zones.forEach((zone, i) => {
    const active = i === index;
    const width = zone.right - zone.left;
    overviewCtx.strokeStyle = active ? "#ffe298" : "#e7f8ff";
    overviewCtx.lineWidth = active ? 3 : 1.5;
    overviewCtx.strokeRect(zone.left, zone.top, width, zone.bottom - zone.top);
    overviewCtx.fillStyle = active ? "#ffe298" : "#102738";
    overviewCtx.fillRect(zone.left + width / 2 - 8, zone.top - 20, 16, 17);
    overviewCtx.fillStyle = active ? "#102738" : "#fff";
    overviewCtx.font = "bold 12px system-ui";
    overviewCtx.textAlign = "center";
    overviewCtx.fillText(i + 1, zone.left + width / 2, zone.top - 7);
    byId("area-button-" + i).setAttribute("aria-pressed", String(active));
  });
  byId("area-note").textContent = "Selected: Area " + (index + 1) + " · " + area().name.replace(" study area", " side");
  updateImages();
}

data.areas.forEach((a, i) => {
  const button = document.createElement("button");
  button.type = "button"; button.id = "area-button-" + i;
  button.textContent = "Area " + (i + 1) + " · " + a.name.replace(" study area", "");
  button.addEventListener("click", () => selectArea(i));
  byId("area-buttons").append(button);
});
overview.addEventListener("click", event => {
  const rect = overview.getBoundingClientRect();
  const x = (event.clientX - rect.left) / rect.width * overview.width;
  const y = (event.clientY - rect.top) / rect.height * overview.height;
  const index = zones.findIndex(zone => x >= zone.left && x <= zone.right &&
    y >= zone.top - 20 && y <= zone.bottom);
  if (index >= 0) selectArea(index);
});
for (const year of years) {
  option(byId("year"), year); option(byId("obs-year"), year);
}
option(byId("obs-season"), "all", "All seasons");
for (const season of seasons) {
  option(byId("season"), season, title(season));
  option(byId("obs-season"), season, title(season));
}
for (const station of [...new Set(data.observations.map(row => row.station))].sort()) option(byId("station"), station);
byId("year").value = "2021"; byId("season").value = "summer";
byId("obs-year").value = "2021"; byId("obs-season").value = "summer";
const preferred = data.observations.find(row => row.date.startsWith("2021") && seasonOf(row.date) === "summer");
if (preferred) byId("station").value = preferred.station;
for (const id of ["year", "season"]) byId(id).addEventListener("change", updateImages);
if (window.GEOBATH_NEURAL_MAPS && window.GEOBATH_NEURAL) {
  for (const name of Object.keys(window.GEOBATH_NEURAL.test)) option(byId("model"), name);
  byId("model").value = window.GEOBATH_NEURAL.selected;
  byId("model-control").hidden = false;
}
for (const id of ["scene", "layer", "model"]) byId(id).addEventListener("change", drawMaps);
for (const id of ["station", "obs-year", "obs-season"]) byId(id).addEventListener("change", renderHistory);
byId("nearest").addEventListener("click", () => {
  if (!fallback) return;
  byId("year").value = fallback.date.slice(0, 4);
  byId("season").value = fallback.season;
  updateImages();
});
for (const id of ["reference", "prediction"]) {
  const canvas = byId(id);
  canvas.addEventListener("click", event => {
    const r = canvas.getBoundingClientRect(), a = area();
    const col = Math.floor((event.clientX - r.left) * data.width / r.width);
    if (col < a.start || col >= a.end) return;
    point = {row: Math.min(data.height - 1, Math.max(0, Math.floor((event.clientY-r.top)*data.height/r.height))), col};
    drawMaps();
  });
  canvas.addEventListener("keydown", event => {
    const delta = {ArrowUp:[-1,0],ArrowDown:[1,0],ArrowLeft:[0,-1],ArrowRight:[0,1]}[event.key];
    if (!delta) return;
    event.preventDefault();
    point.row = Math.max(0, Math.min(data.height-1, point.row + delta[0]));
    point.col = Math.max(area().start, Math.min(area().end-1, point.col + delta[1]));
    drawMaps();
  });
}
byId("export").addEventListener("click", () => {
  const rows = currentRows.map(row => [row.station, row.date, row.value, row.lat, row.lon].join(","));
  const url = URL.createObjectURL(new Blob([["station,date,turbidity_ntu,latitude,longitude", ...rows].join("\n")], {type:"text/csv"}));
  const link = document.createElement("a"); link.href = url; link.download = "western-erie-field-measurements.csv";
  link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
});
selectArea(areaIndex); renderHistory(); renderScores(); renderNeuralScores();
