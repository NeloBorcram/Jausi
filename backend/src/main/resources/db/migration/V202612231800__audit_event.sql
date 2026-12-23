-- Add-only audit storage. IDs are intentionally not foreign keys: removing an account must
-- not silently remove its audit history. Retention and privileged access precede activation.
create table audit_event (
    id bigint generated always as identity primary key,
    actor_account_id bigint not null check (actor_account_id > 0),
    target_account_id bigint check (target_account_id > 0),
    action text not null check (action in ('ROLE_CHANGE', 'ACCOUNT_SUSPEND', 'INVITATION_CREATE', 'AUDIT_READ')),
    outcome text not null check (outcome in ('SUCCESS', 'FAILURE', 'DENIED')),
    occurred_at timestamptz not null default clock_timestamp()
);
create index audit_event_actor_recent_idx on audit_event (actor_account_id, id desc);

create function reject_audit_event_change() returns trigger language plpgsql as $$
begin
    raise exception 'Audit events are append-only';
end;
$$;
create trigger audit_event_no_change before update or delete on audit_event
    for each statement execute function reject_audit_event_change();
create trigger audit_event_no_truncate before truncate on audit_event
    for each statement execute function reject_audit_event_change();
