-- Record neutral delivery attempts only; the verified recipient and SMTP diagnostics never persist.
create table experience_beta_mail_attempt (
    target_id bigint not null references account(id) on delete cascade,
    request_id uuid not null,
    attempted_at timestamptz not null default clock_timestamp(),
    outcome text not null check (outcome in ('ATTEMPTING', 'ACCEPTED', 'SKIPPED', 'UNCONFIRMED')),
    primary key (target_id, request_id)
);
create index experience_beta_mail_attempt_latest
    on experience_beta_mail_attempt(target_id, attempted_at desc, request_id);
