-- Additive, dormant until the separate deletion and retention approvals are configured.
create table retired_identity (
    binding_digest bytea primary key check (octet_length(binding_digest) = 32),
    requested_at timestamptz not null default clock_timestamp(),
    completed_at timestamptz
);
create table linked_account_deletion (
    account_id bigint primary key references account(id) on delete cascade,
    operation_id uuid not null unique,
    singleton boolean not null default true unique check (singleton),
    issuer varchar(512) not null,
    subject varchar(255) not null,
    requested_at timestamptz not null default clock_timestamp()
);
create table linked_account_deletion_event (
    id bigint generated always as identity primary key,
    operation_id uuid not null,
    actor_id bigint not null check (actor_id > 0),
    phase text not null check (phase in ('REQUESTED', 'RETRY', 'COMPLETE')),
    occurred_at timestamptz not null default clock_timestamp()
);
create trigger linked_deletion_event_immutable before update or delete or truncate
    on linked_account_deletion_event for each statement execute function reject_audit_event_change();

-- The durable slot is coordinated with the existing admin ledger, including older app versions.
create function reserve_identity_deletion() returns trigger language plpgsql as $$
begin
    perform pg_advisory_xact_lock(74192, 1);
    if exists (select 1 from admin_action_pending) then
        raise exception 'An administrative operation is pending';
    end if;
    return new;
end;
$$;
create trigger reserve_identity_deletion before insert on linked_account_deletion
    for each row execute function reserve_identity_deletion();
create function guard_admin_during_identity_deletion() returns trigger language plpgsql as $$
begin
    perform pg_advisory_xact_lock(74192, 1);
    if exists (select 1 from linked_account_deletion) then
        raise exception 'An identity deletion is pending';
    end if;
    return new;
end;
$$;
create trigger guard_admin_during_identity_deletion before insert on admin_action_intent
    for each row execute function guard_admin_during_identity_deletion();

-- A late callback or an older app cannot recreate a retired issuer/subject binding.
create function reject_retired_identity() returns trigger language plpgsql as $$
begin
    if new.oidc_issuer is not null and exists (
        select 1 from retired_identity where binding_digest =
            sha256(convert_to(new.oidc_issuer || E'\n' || new.oidc_subject, 'UTF8'))
    ) then
        raise exception using errcode = '23505', constraint = 'retired_identity_binding',
            message = 'Identity binding is unavailable';
    end if;
    return new;
end;
$$;
create trigger reject_retired_identity before insert or update of oidc_issuer, oidc_subject
    on account for each row execute function reject_retired_identity();
