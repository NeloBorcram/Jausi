"use strict";
const endpoint = "https://raw.githubusercontent.com/NeloBorcram/Jausi/status-data/status.json";
const byId = (id) => document.getElementById(id);
const set = (id, value) => { byId(id).textContent = value; };
const formatDate = (date) => new Date(date).toLocaleString(undefined, {dateStyle:"medium",timeStyle:"short"});
const dayMs = 864e5;
let current = null;

function render(data) {
  const age = Date.now() - Date.parse(data?.checkedAt);
  const known = Number.isFinite(age) && age >= -60000 && age < 45 * 60000;
  const state = known && ["UP","DOWN"].includes(data.state) ? data.state : "UNKNOWN";
  set("state", state === "UP" ? "Operational" : state === "DOWN" ? "Service unavailable" : "Status unknown");
  byId("dot").className = "dot " + state.toLowerCase();
  set("freshness", Number.isFinite(age) ? "Last check: " + formatDate(data.checkedAt) + (known ? "" : " (stale)") : "No current measurement.");
  const pct = data?.availabilityPercent;
  set("availability", typeof pct === "number" && pct >= 0 && pct <= 100 && data.sampleCount > 0 ? pct.toFixed(2) + "%" : "—");
  set("count", Number.isSafeInteger(data?.sampleCount) && data.sampleCount > 0 ? data.sampleCount + " observed checks" : "No samples");
  set("version", state === "UP" && /^\d+\.\d+\.\d+$/.test(data.version || "") ? "v" + data.version : "—");
  set("latency", state === "UP" && Number.isFinite(data.latencyMs) ? data.latencyMs + " ms" : "—");
  const samples = Array.isArray(data?.samples) ? data.samples : [];
  const days = byId("days");
  days.replaceChildren();
  const today = Date.parse(new Date().toISOString().slice(0,10));
  for (let i=29;i>=0;i--) {
    const date = new Date(today-i*dayMs).toISOString().slice(0,10);
    const observed = samples.filter((s) => typeof s.at === "string" && s.at.startsWith(date) && ["UP","DOWN"].includes(s.state));
    const passed = observed.filter((s) => s.state === "UP").length;
    const day = document.createElement("span");
    day.className = "day " + (!observed.length ? "" : passed === observed.length ? "up" : passed ? "mixed" : "down");
    day.title = date + ": " + (observed.length ? passed + "/" + observed.length + " checks passed" : "No samples");
    day.setAttribute("aria-label", day.title);
    days.append(day);
  }
  const incidents = byId("incidents");
  incidents.replaceChildren();
  const events = Array.isArray(data?.incidents) ? data.incidents : [];
  for (const event of events.slice(-10).reverse()) {
    if (!["UP","DOWN"].includes(event.state) || !Number.isFinite(Date.parse(event.at))) continue;
    const li = document.createElement("li");
    li.textContent = formatDate(event.at) + " — " + (event.state === "UP" ? "Recovered" : "Outage confirmed");
    incidents.append(li);
  }
  if (!incidents.children.length) {
    const li = document.createElement("li");
    li.textContent="No recorded incidents in the selected window.";
    incidents.append(li);
  }
}

async function refresh() {
  try {
    const response = await fetch(endpoint, {cache:"no-store",credentials:"omit",signal:AbortSignal.timeout(10000)});
    if (!response.ok) throw new Error("Status feed unavailable");
    const data = await response.json();
    if (data.schemaVersion !== 1) throw new Error("Unrecognized status feed");
    current = data;
    render(current);
  } catch {
    // Retain historical data but never keep displaying a stale current state after fetch failure.
    render(current ? {...current,checkedAt:null} : null);
    set("freshness","Status feed unavailable; displayed history may be stale.");
  }
}
refresh();
setInterval(refresh, 60000);
