-- Dormant, additive ledger for private admin operations. No writer endpoint is registered.
-- The singleton pending slot serializes operations within this app's single realm/database.
-- Identity data is limited to an opaque binding digest; no access tokens or e-mail addresses.
create table admin_action_intent (
    operation_id uuid primary key,
    actor_account_id bigint not null check (actor_account_id > 0),
    target_account_id bigint not null check (target_account_id > 0 and target_account_id <> actor_account_id),
    action text not null check (action in (
        'SUSPEND', 'RESUME', 'SEND_VERIFICATION_EMAIL', 'SEND_PASSWORD_RESET', 'GRANT_ROLE', 'REVOKE_ROLE'
    )),
    target_role text,
    target_binding_digest text collate "C" not null check (target_binding_digest ~ '^[0-9a-f]{64}$'),
    occurred_at timestamptz not null default clock_timestamp(),
    check (
        (action in ('GRANT_ROLE', 'REVOKE_ROLE') and target_role is not null and target_role in ('OWNER', 'ADMIN', 'MODERATOR', 'DEV'))
        or (action not in ('GRANT_ROLE', 'REVOKE_ROLE') and target_role is null)
    )
);

create table admin_action_result (
    operation_id uuid primary key references admin_action_intent (operation_id),
    outcome text not null check (outcome in ('SUCCESS', 'CONFIRMED_FAILURE')),
    occurred_at timestamptz not null default clock_timestamp()
);

create table admin_action_pending (
    singleton boolean primary key default true check (singleton),
    operation_id uuid not null unique references admin_action_intent (operation_id)
);

-- The events are immutable; the derived coordination slot can only be modified by their triggers.
create trigger admin_action_intent_no_change before update or delete on admin_action_intent
    for each statement execute function reject_audit_event_change();
create trigger admin_action_intent_no_truncate before truncate on admin_action_intent
    for each statement execute function reject_audit_event_change();
create trigger admin_action_result_no_change before update or delete on admin_action_result
    for each statement execute function reject_audit_event_change();
create trigger admin_action_result_no_truncate before truncate on admin_action_result
    for each statement execute function reject_audit_event_change();

create function reject_direct_admin_action_pending_change() returns trigger language plpgsql as $$
begin
    if pg_trigger_depth() < 2 then
        raise exception 'Pending admin action is managed by its ledger events';
    end if;
    return null;
end;
$$;
create trigger admin_action_pending_no_direct_change before insert or update or delete or truncate on admin_action_pending
    for each statement execute function reject_direct_admin_action_pending_change();

create function reserve_admin_action_slot() returns trigger language plpgsql as $$
begin
    -- If another intent is pending, uniqueness rejects the complete statement atomically.
    insert into admin_action_pending (operation_id) values (new.operation_id);
    return new;
end;
$$;
create trigger admin_action_intent_reserve after insert on admin_action_intent
    for each row execute function reserve_admin_action_slot();

create function release_admin_action_slot() returns trigger language plpgsql as $$
begin
    -- Only a terminal event for exactly the pending operation may release the slot.
    delete from admin_action_pending where operation_id = new.operation_id;
    if not found then
        raise exception 'Admin action is not pending';
    end if;
    return new;
end;
$$;
create trigger admin_action_result_release after insert on admin_action_result
    for each row execute function release_admin_action_slot();
