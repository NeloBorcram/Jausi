/** A guide starts a new, ephemeral catalogue search; it does not persist preferences. */
export function guidedRecipeControls(diet: unknown, priority: unknown) {
  return {
    query: "",
    filter: diet === "vegan" || diet === "vegetarian" ? diet : "all",
    sort:
      priority === "time" || priority === "ingredients" ? priority : "curated",
  };
}
