-- Optional private source link; recipe deletion removes it automatically.
alter table recipe add column starter_key varchar(80);
alter table recipe add constraint recipe_starter_key_ck
    check (starter_key is null or starter_key ~ '^[a-z0-9]+(-[a-z0-9]+)*$');
alter table recipe add constraint recipe_account_starter_uk unique (account_id, starter_key);

-- Account-wide preference, independent of the optional cooking profile.
create table account_starter_copy_preference (
    account_id bigint primary key references account(id) on delete cascade,
    mode varchar(6) not null check (mode in ('ASK', 'ALWAYS', 'NEVER'))
);
