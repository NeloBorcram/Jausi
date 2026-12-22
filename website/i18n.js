// One page, two languages. German lives in index.html (it also works without this script), English lives here.
// Every key matches a data-i18n attribute. Texts are our own and may contain simple markup.
const english = {
  title: "Jausi – What’s in? What’s cooking?",
  skip: "Skip to content",
  navTry: "Try it",
  navHow: "How it works",
  navHelp: "Help",
  signIn: "Sign in",
  heroTitle: "What’s in?<br>What’s cooking?",
  heroText: "Jausi compares your pantry with your own recipes and shows you what you can cook today.",
  open: "Open Jausi",
  noInstall: "Runs in your browser, nothing to install.",
  demoTitle: "What’s in your kitchen?",
  demoText: "Tap what you have. The recipes react right away, just like in the app.",
  pantry: "Your pantry",
  rice: "Rice",
  tomato: "Tomato",
  onion: "Onion",
  egg: "Egg",
  flour: "Flour",
  milk: "Milk",
  pasta: "Pasta",
  cheese: "Cheese",
  potatoes: "Potatoes",
  carrot: "Carrot",
  leek: "Leek",
  recipes: "Your recipes",
  dishRice: "Tomato rice",
  dishEggRice: "Egg fried rice",
  dishPancakes: "Pancakes",
  dishPasta: "Cheesy pasta",
  dishSoup: "Potato soup",
  demoNote: "Sample recipes. Jausi checks whether you have an ingredient, not how much of it.",
  howTitle: "Three steps to dinner",
  step1Title: "Type in your pantry",
  step1Text: "A few letters are enough and Jausi suggests the ingredient. Tap it and it’s in your pantry.",
  step2Title: "Save your recipes",
  step2Text: "Your own dishes with ingredients, quantities, servings and steps, all in one place.",
  step3Title: "See what works",
  step3Text: "Every recipe says “can cook” or tells you what’s missing. The filter shows only what you can cook right now.",
  wasteTitle: "Too good for the bin",
  wasteText: "Austrian households produced around 40 kilos of avoidable food waste per person in 2022. Cook what you already have first.",
  wasteSource: "Source: <a href=\"https://www.bmluk.gv.at/themen/abfall-und-kreislaufwirtschaft/abfallvermeidung/lebensmittel/oesterreich/haushalte.html\">BMLUK, food waste in households (in German)</a>",
  extrasTitle: "Handy every day",
  devicesTitle: "On every device",
  devicesText: "With your account you see your pantry and recipes on your phone and laptop.",
  offlineTitle: "Offline too",
  offlineText: "No signal in the supermarket? You can still read what was last loaded.",
  languagesTitle: "English and German",
  languagesText: "Switch the language at the top of the app, ingredients included.",
  faqTitle: "Good to know",
  costQ: "Does Jausi cost anything?",
  costA: "No. Jausi has no payments and shows no ads.",
  installQ: "Do I have to install anything?",
  installA: "No. You open Jausi in the browser on your phone, tablet or computer.",
  recipesQ: "Does it come with recipes?",
  recipesA: "No, your archive starts empty. You add the dishes you like to cook. Two or three are enough to get going.",
  amountsQ: "Does Jausi work with quantities?",
  amountsA: "You can add quantities to a recipe. The comparison only looks at whether you have an ingredient.",
  passwordQ: "What if I forget my password?",
  passwordA: "You can’t reset it yet. Use a password just for Jausi and keep it safe.",
  deleteQ: "Can I delete my account?",
  deleteA: "Yes, at any time in the app, along with your pantry and recipes. Read more in the <a href=\"https://app.jausi.at/privacy\">privacy policy</a>.",
  contactTitle: "Still stuck? Write to us.",
  contactText: "Something not working, or got an idea? For questions about your account, please write from the email address you sign in with.",
  contactHint: "Never send us your password.",
  endTitle: "Check the fridge.<br>Jausi does the rest.",
  signUp: "Create account",
  project: "<strong>Jausi is a student project</strong> by four students and a demo, not a commercial service.",
  footer: "Jausi, student project 2026",
  contact: "Contact",
  imprint: "Legal notice",
  privacy: "Privacy",
  source: "Source code",
  heroAlt: "Recipe archive in Jausi: the “Can cook” filter shows pancakes, spaghetti with tomato sauce and tomato rice.",
  step1Alt: "Pantry in Jausi: typing “car” brings up suggestions such as caraway seeds, cardamom and carrot.",
  step2Alt: "Tomato rice recipe in Jausi with two servings, 25 minutes and the list of ingredients.",
  step3Alt: "Vegetable curry recipe in Jausi: coconut milk and curry paste are marked as missing.",
  fridgeAlt: "Open fridge at night with the Jausi characters sitting and waving among jars and vegetables.",
  navLabel: "Page",
  footerLabel: "Contact and legal",
  description: "Jausi matches your pantry with your own recipes and shows you what you can cook today. Right in your browser.",
};
const german = {};
const storageKey = "jausi.locale"; // same name as in the app
const root = document.documentElement;
let locale = startLocale();

function known(value) {
  return value === "de" || value === "en" ? value : undefined;
}

/** ?lang=en in a link wins, then the last choice, then the browser language; otherwise German. */
function startLocale() {
  const linked = known(new URLSearchParams(location.search).get("lang"));
  if (linked) return linked;
  try {
    const stored = known(localStorage.getItem(storageKey));
    if (stored) return stored;
  } catch {
    // Storage is blocked, e.g. in a private window.
  }
  for (const language of navigator.languages ?? []) {
    const found = known(language.toLowerCase().split("-")[0]);
    if (found) return found;
  }
  return "de";
}

/** Visits every translatable spot with its key and a getter and setter for its text. */
function eachText(visit) {
  for (const el of document.querySelectorAll("[data-i18n]")) {
    visit(el.dataset.i18n, () => el.innerHTML, (value) => (el.innerHTML = value));
  }
  for (const [data, attribute] of [["i18nAlt", "alt"], ["i18nLabel", "aria-label"], ["i18nContent", "content"]]) {
    const selector = `[data-${data.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}]`;
    for (const el of document.querySelectorAll(selector)) {
      visit(el.dataset[data], () => el.getAttribute(attribute), (value) => el.setAttribute(attribute, value));
    }
  }
}

function show(next) {
  const isEnglish = next === "en";
  root.lang = isEnglish ? "en" : "de-AT";
  eachText((key, get, set) => {
    german[key] ??= get();
    set(isEnglish ? english[key] : german[key]);
  });
  for (const image of document.querySelectorAll("[data-en-src]")) {
    image.dataset.deSrc ??= image.getAttribute("src");
    image.src = isEnglish ? image.dataset.enSrc : image.dataset.deSrc;
  }
  const button = document.getElementById("lang");
  button.textContent = isEnglish ? "DE" : "EN";
  button.lang = isEnglish ? "de" : "en";
  button.setAttribute("aria-label", isEnglish ? "DE – Auf Deutsch umschalten" : "EN – Switch to English");
  document.dispatchEvent(new Event("jausi:language"));
}

/** Loads the screenshots of the other language first, so they do not pop in late. */
function preload(next) {
  const loads = [...document.querySelectorAll("[data-en-src]")].map((el) => {
    const image = new Image();
    image.src = next === "en" ? el.dataset.enSrc : el.dataset.deSrc;
    return image.decode();
  });
  return Promise.race([Promise.allSettled(loads), new Promise((resolve) => setTimeout(resolve, 600))]);
}

async function switchLanguage() {
  const next = locale === "de" ? "en" : "de";
  locale = next;
  try {
    localStorage.setItem(storageKey, next);
  } catch {
    // The choice then lasts for this visit only.
  }
  const url = new URL(location.href);
  url.searchParams.delete("lang");
  history.replaceState(null, "", url);
  await preload(next);
  if (locale !== next) return; // clicked again in the meantime
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (calm || !document.startViewTransition) show(next);
  else document.startViewTransition(() => show(next)).ready.catch(() => {}); // skipped by a newer one
}

// English visitors should not see German flash up first.
if (locale === "en") root.classList.add("translating");
document.addEventListener("DOMContentLoaded", () => {
  const button = document.getElementById("lang");
  show(locale);
  button.hidden = false;
  button.addEventListener("click", switchLanguage);
  root.classList.remove("translating");
});
