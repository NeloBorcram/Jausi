-- Bearer grants are restricted to the issuing browser login and a fixed set of recipe scopes.
create table recipe_integration_grant (
    id uuid primary key,
    account_id bigint not null references account(id) on delete cascade,
    session_id varchar(255) not null,
    token_hash varchar(64) not null unique check (token_hash ~ '^[a-f0-9]{64}$'),
    scopes varchar(160) not null,
    expires_at timestamptz not null
);
create index recipe_integration_grant_account_ix on recipe_integration_grant(account_id);
