-- Optional personal OAuth connections; no credential plaintext or administrator privileges.
create table recipe_oauth_connection (
    id uuid primary key,
    account_id bigint not null references account(id) on delete cascade,
    client_id varchar(128) not null,
    resource varchar(512) not null,
    credential_binding varchar(64) not null check (credential_binding ~ '^[a-f0-9]{64}$'),
    scopes varchar(160) not null,
    access_hash varchar(64) not null unique check (access_hash ~ '^[a-f0-9]{64}$'),
    access_expires_at timestamptz not null,
    idle_expires_at timestamptz not null,
    expires_at timestamptz not null,
    created_at timestamptz not null,
    last_used_at timestamptz not null,
    revoked_at timestamptz
);
create index recipe_oauth_connection_account_ix on recipe_oauth_connection(account_id);

create table recipe_oauth_refresh_token (
    token_hash varchar(64) primary key check (token_hash ~ '^[a-f0-9]{64}$'),
    connection_id uuid not null references recipe_oauth_connection(id) on delete cascade,
    used_at timestamptz
);
create index recipe_oauth_refresh_token_connection_ix on recipe_oauth_refresh_token(connection_id);
create unique index recipe_oauth_refresh_current_ix on recipe_oauth_refresh_token(connection_id)
    where used_at is null;
