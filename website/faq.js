// Opens and closes the answers softly. Without this script <details> still works, just without motion.
const calm = matchMedia("(prefers-reduced-motion: reduce)");

for (const item of document.querySelectorAll(".answers details")) {
  const summary = item.querySelector("summary");
  let motion;

  summary.addEventListener("click", (event) => {
    if (calm.matches) return;
    event.preventDefault();
    const opening = !item.open || item.classList.contains("closing");
    const from = item.offsetHeight;
    motion?.cancel();
    item.classList.toggle("closing", !opening);
    item.open = true;
    const border = item.offsetHeight - item.clientHeight;
    const to = opening ? item.offsetHeight : summary.offsetHeight + border;
    motion = item.animate({ height: [`${from}px`, `${to}px`] }, { duration: 320, easing: "cubic-bezier(.3, 0, .2, 1)" });
    motion.onfinish = () => {
      item.open = opening;
      item.classList.remove("closing");
    };
  });
}
