-- Personal opt-outs cannot create features, roles or grants.
create table account_feature_preferences (
    account_id bigint not null references account (id) on delete cascade,
    feature_key varchar(64) not null check (feature_key = 'developer-preview'),
    enabled boolean not null,
    updated_at timestamp with time zone not null default current_timestamp,
    primary key (account_id, feature_key)
);
