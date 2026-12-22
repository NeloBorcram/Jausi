// Small matching demo: an ingredient is either there or not, as in the app. Nothing is stored or sent.
const texts = {
  de: {
    done: "alles da",
    missing: (count) => (count === 1 ? "1 fehlt" : `${count} fehlen`),
    list: (names) => `Es fehlt: ${names}`,
    none: "Noch geht sich kein Rezept aus.",
    sum: (count, total) => `${count} von ${total} Rezepten ${count === 1 ? "geht" : "gehen"} sich aus.`,
  },
  en: {
    done: "can cook",
    missing: (count) => `${count} missing`,
    list: (names) => `Missing: ${names}`,
    none: "No recipe is complete yet.",
    sum: (count, total) => `You can cook ${count} of ${total} recipes.`,
  },
};
const chips = [...document.querySelectorAll("#chips button")];
const dishes = [...document.querySelectorAll("#dishes li")];
const sum = document.getElementById("sum");

function update() {
  const text = document.documentElement.lang === "en" ? texts.en : texts.de;
  const names = Object.fromEntries(chips.map((chip) => [chip.dataset.id, chip.textContent]));
  const pantry = new Set(
    chips.filter((chip) => chip.getAttribute("aria-pressed") === "true").map((chip) => chip.dataset.id),
  );
  let complete = 0;
  for (const dish of dishes) {
    const needs = dish.dataset.needs.split(",");
    const missing = needs.filter((id) => !pantry.has(id));
    const state = dish.querySelector(".state");
    const done = missing.length === 0;
    if (done) complete += 1;
    state.classList.toggle("ok", done);
    state.textContent = done ? text.done : text.missing(missing.length);
    dish.querySelector("small").textContent = done ? needs.map((id) => names[id]).join(", ") : text.list(missing.map((id) => names[id]).join(", "));
  }
  sum.textContent = complete === 0 ? text.none : text.sum(complete, dishes.length);
}

for (const chip of chips) {
  chip.addEventListener("click", () => {
    chip.setAttribute("aria-pressed", String(chip.getAttribute("aria-pressed") !== "true"));
    update();
  });
}

document.addEventListener("jausi:language", update);
