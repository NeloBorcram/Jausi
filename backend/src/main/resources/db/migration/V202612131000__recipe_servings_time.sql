-- Optional servings and preparation time of a recipe (#241); existing recipes stay without values.
alter table recipe add column servings smallint
    constraint recipe_servings_ck check (servings between 1 and 99);
alter table recipe add column preparation_minutes integer
    constraint recipe_preparation_minutes_ck check (preparation_minutes between 1 and 1440);
