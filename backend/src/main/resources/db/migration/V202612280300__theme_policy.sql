-- Optional instance setting; no change to any personal theme preference.
create table theme_policy (
    singleton boolean primary key check (singleton),
    theme text check (theme in ('classic', 'elegant', 'light', 'dark', 'contrast', 'system')),
    mode text not null check (mode in ('DEFAULT', 'ENFORCED')),
    revision bigint not null check (revision between 0 and 9007199254740991),
    check (mode = 'DEFAULT' or theme is not null)
);
insert into theme_policy values (true, null, 'DEFAULT', 0);

-- A separate append-only history avoids introducing a new general audit enum
-- that the rollback baseline cannot deserialize.
create table theme_policy_change (
    revision bigint primary key check (revision between 1 and 9007199254740991),
    theme text check (theme in ('classic', 'elegant', 'light', 'dark', 'contrast', 'system')),
    mode text not null check (mode in ('DEFAULT', 'ENFORCED')),
    actor_account_id bigint not null check (actor_account_id > 0),
    changed_at timestamptz not null default clock_timestamp(),
    check (mode = 'DEFAULT' or theme is not null)
);
create trigger theme_policy_change_no_change before update or delete on theme_policy_change
    for each statement execute function reject_audit_event_change();
create trigger theme_policy_change_no_truncate before truncate on theme_policy_change
    for each statement execute function reject_audit_event_change();
