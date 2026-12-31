create table personal_access_token (
    id uuid primary key,
    account_id bigint not null references account(id) on delete cascade,
    name varchar(80) not null,
    token_hash varchar(64) not null unique check (token_hash ~ '^[a-f0-9]{64}$'),
    scopes varchar(512) not null,
    created_at timestamptz not null,
    expires_at timestamptz not null check (expires_at > created_at),
    revoked_at timestamptz
);
create index personal_access_token_account_ix on personal_access_token(account_id);
