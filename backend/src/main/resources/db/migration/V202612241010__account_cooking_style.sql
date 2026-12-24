-- Additive nullable columns; list values are canonical bounded preference codes.
alter table account_preferences
    add column cooking_skill varchar(24) check (cooking_skill in ('BEGINNER', 'INTERMEDIATE', 'EXPERIENCED')),
    add column preferred_effort varchar(24) check (preferred_effort in ('SIMPLE', 'STANDARD', 'PROJECT')),
    add column preferred_cuisine varchar(24) check (preferred_cuisine in ('AUSTRIAN', 'MEDITERRANEAN', 'ASIAN', 'LATIN_AMERICAN', 'MIDDLE_EASTERN', 'OTHER')),
    add column preferred_budget varchar(24) check (preferred_budget in ('ECONOMICAL', 'BALANCED', 'FLEXIBLE')),
    add column household_size integer check (household_size between 1 and 20),
    add column disliked_ingredients varchar(128),
    add column available_equipment varchar(128),
    add column preferred_categories varchar(128);

alter table account_preferences drop constraint account_preferences_not_empty;
alter table account_preferences add constraint account_preferences_not_empty check (
    diet is not null
    or preferred_cooking_minutes is not null
    or preferred_servings is not null
    or cooking_skill is not null
    or preferred_effort is not null
    or preferred_cuisine is not null
    or preferred_budget is not null
    or household_size is not null
    or disliked_ingredients is not null
    or available_equipment is not null
    or preferred_categories is not null
);
