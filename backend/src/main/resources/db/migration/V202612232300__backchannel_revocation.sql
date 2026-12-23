-- Internal and inactive until the signed-token endpoint and session checks are integrated.
-- Never delete a revocation merely because its logout token expires. No automatic cleanup.
create table backchannel_revocation (
    id bigint generated always as identity primary key,
    issuer text collate "C" not null check (octet_length(issuer) between 1 and 512),
    client_id text collate "C" not null check (octet_length(client_id) between 1 and 255),
    session_id text collate "C" not null check (octet_length(session_id) between 1 and 255),
    subject text collate "C" check (octet_length(subject) between 1 and 255),
    token_id text collate "C" not null check (octet_length(token_id) between 1 and 255),
    -- Preserve exact Instant precision for replay comparison rather than rounding in timestamptz.
    expiry_second bigint not null,
    expiry_nano integer not null check (expiry_nano between 0 and 999999999),
    recorded_at timestamptz not null default clock_timestamp(),
    unique (issuer, client_id, token_id)
);
create index backchannel_revocation_session_idx
    on backchannel_revocation (issuer, client_id, session_id, subject);
