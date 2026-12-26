-- Optional product cohorts, never authorization roles.
alter table experience_flag drop constraint experience_flag_audience_check;
alter table experience_flag add constraint experience_flag_audience_check
    check (audience in ('NONE', 'NEW', 'ALL', 'BETA', 'SELECTED'));
alter table experience_flag_change drop constraint experience_flag_change_audience_check;
alter table experience_flag_change add constraint experience_flag_change_audience_check
    check (audience in ('NONE', 'NEW', 'ALL', 'BETA', 'SELECTED'));
alter table experience_flag_change add column target_ids text not null default '';

create table experience_selected_target (
    feature_key text not null references experience_flag(feature_key) on delete cascade,
    target_id bigint not null references account(id) on delete cascade,
    primary key (feature_key, target_id)
);
create index experience_selected_target_account on experience_selected_target(target_id);

create table experience_beta_roster (
    singleton boolean primary key check (singleton),
    revision bigint not null check (revision >= 0)
);
insert into experience_beta_roster values (true, 0);
create table experience_beta_member (
    target_id bigint primary key references account(id) on delete cascade
);
create table experience_beta_change (
    revision bigint primary key check (revision > 0),
    actor_account_id bigint not null check (actor_account_id > 0),
    target_ids text not null,
    changed_at timestamptz not null default clock_timestamp()
);
create trigger experience_beta_change_no_change before update or delete on experience_beta_change
    for each statement execute function reject_audit_event_change();
create trigger experience_beta_change_no_truncate before truncate on experience_beta_change
    for each statement execute function reject_audit_event_change();
