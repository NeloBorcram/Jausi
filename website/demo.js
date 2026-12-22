// Small matching demo: an ingredient is either there or not, as in the app. Nothing is stored or sent.
const chips = [...document.querySelectorAll("#chips button")];
const dishes = [...document.querySelectorAll("#dishes li")];
const sum = document.getElementById("sum");

function update() {
  const pantry = new Set(
    chips.filter((chip) => chip.getAttribute("aria-pressed") === "true").map((chip) => chip.textContent),
  );
  let complete = 0;
  for (const dish of dishes) {
    const needs = dish.dataset.needs.split(",");
    const missing = needs.filter((name) => !pantry.has(name));
    const state = dish.querySelector(".state");
    const done = missing.length === 0;
    if (done) complete += 1;
    state.classList.toggle("ok", done);
    state.textContent = done ? "alles da" : missing.length === 1 ? "1 fehlt" : `${missing.length} fehlen`;
    dish.querySelector("small").textContent = done ? needs.join(", ") : `Es fehlt: ${missing.join(", ")}`;
  }
  const verb = complete === 1 ? "geht" : "gehen";
  sum.textContent = complete === 0 ? "Noch geht sich kein Rezept aus." : `${complete} von ${dishes.length} Rezepten ${verb} sich aus.`;
}

for (const chip of chips) {
  chip.addEventListener("click", () => {
    chip.setAttribute("aria-pressed", String(chip.getAttribute("aria-pressed") !== "true"));
    update();
  });
}
