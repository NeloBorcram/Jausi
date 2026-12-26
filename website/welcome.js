// Remember opening the app on this browser. The public About page stays directly accessible.
(() => {
  const openedAppKey = "jausi.welcome.opened-app";
  const query = new URLSearchParams(location.search);
  const home = location.pathname === "/" || location.pathname === "/index.html";
  // The installed app's About links use only ?lang until its next release.
  const about = query.has("about") || ["de", "en"].includes(query.get("lang"));

  if (home && !location.hash && !about) {
    try {
      if (localStorage.getItem(openedAppKey) === "1") {
        location.replace("https://app.jausi.at/");
        return;
      }
    } catch {
      // The welcome page still works in browsers that block storage.
    }
  }

  document.addEventListener("click", (event) => {
    if (!event.target?.closest?.("a[data-app-entry]")) return;
    try {
      localStorage.setItem(openedAppKey, "1");
    } catch {
      // Opening the app works even when this browser cannot remember the choice.
    }
  });
})();
