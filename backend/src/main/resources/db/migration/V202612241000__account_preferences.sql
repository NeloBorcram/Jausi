-- Optional preferences are isolated from authentication and authorization.
create table account_preferences (
    account_id bigint primary key references account (id) on delete cascade,
    diet varchar(16) check (diet in ('FLEXIBLE', 'VEGETARIAN', 'VEGAN')),
    preferred_cooking_minutes integer check (preferred_cooking_minutes between 1 and 240),
    preferred_servings integer check (preferred_servings between 1 and 12),
    constraint account_preferences_not_empty check (
        diet is not null or preferred_cooking_minutes is not null or preferred_servings is not null
    )
);
