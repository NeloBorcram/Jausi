-- Private quick-add history. Independent of list lifecycle, removed with its account.
create table shopping_history (
    account_id bigint not null references account(id) on delete cascade,
    identity_key text not null,
    ingredient_id bigint references ingredient(id),
    custom_name text,
    category text not null check (category in ('PRODUCE', 'DAIRY', 'MEAT_FISH', 'FROZEN',
        'BAKERY', 'PANTRY', 'DRINKS', 'SWEETS', 'HOUSEHOLD', 'OTHER')),
    uses integer not null check (uses > 0),
    last_used timestamptz not null default now(),
    primary key (account_id, identity_key),
    check (
        (ingredient_id is not null and custom_name is null)
        or (ingredient_id is null and custom_name is not null
            and length(custom_name) between 1 and 100 and btrim(custom_name) <> '')
    )
);
-- Existing private lists provide a starting vocabulary, not inferred dates.
-- Do not attribute currently shared lists to an individual.
with old_items as (
    select l.account_id, case when i.ingredient_id is not null
        then 'ingredient:' || i.ingredient_id::text
        else 'custom:' || lower(i.custom_name) end as identity_key,
        i.ingredient_id, i.custom_name, i.category, i.id
    from shopping_item i join shopping_list l on l.id = i.list_id
    where not exists (select 1 from shopping_list_member m where m.list_id = l.id)
), unique_items as (
    select distinct on (account_id, identity_key) account_id, identity_key, ingredient_id,
        custom_name, category, count(*) over (partition by account_id, identity_key) as uses, id
    from old_items order by account_id, identity_key, id desc
), ranked as (
    select *, row_number() over (partition by account_id order by id desc) as position
    from unique_items
)
insert into shopping_history (account_id, identity_key, ingredient_id, custom_name, category, uses)
select account_id, identity_key, ingredient_id, custom_name, category, uses::integer
from ranked where position <= 1000;
