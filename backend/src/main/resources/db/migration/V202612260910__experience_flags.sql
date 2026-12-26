-- Existing accounts deliberately retain unknown creation times. Inserts after this
-- migration receive a server-owned timestamp; no user supplied or inferred date.
alter table account add column created_at timestamptz;
alter table account alter column created_at set default clock_timestamp();

create table experience_flag (
    feature_key text primary key check (feature_key in ('preference-wizard')),
    audience text not null check (audience in ('NONE', 'NEW', 'ALL')),
    revision bigint not null check (revision >= 0),
    enabled_at timestamptz
);
insert into experience_flag (feature_key, audience, revision, enabled_at)
values ('preference-wizard', 'NONE', 0, null);

create table experience_flag_change (
    feature_key text not null references experience_flag(feature_key),
    revision bigint not null check (revision > 0),
    audience text not null check (audience in ('NONE', 'NEW', 'ALL')),
    actor_account_id bigint not null check (actor_account_id > 0),
    changed_at timestamptz not null default clock_timestamp(),
    primary key (feature_key, revision)
);

create trigger experience_flag_change_no_change before update or delete on experience_flag_change
    for each statement execute function reject_audit_event_change();
create trigger experience_flag_change_no_truncate before truncate on experience_flag_change
    for each statement execute function reject_audit_event_change();
