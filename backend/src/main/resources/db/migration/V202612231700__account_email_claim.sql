-- Old app versions key offline data by normalized email. Reserve replaced addresses
-- transactionally, including inserts performed by N-1 and other connections.
-- The digest is pseudonymous personal data. Do not release retired claims until the
-- approved retention policy and stable offline identity are in place (ADR-0012).
create table account_email_claim (
    email_digest bytea primary key,
    retired_at timestamptz,
    constraint account_email_digest_ck check (octet_length(email_digest) = 32)
);

-- Prevent concurrent writes during backfill and trigger installation.
lock table account in share row exclusive mode;
insert into account_email_claim (email_digest)
    select sha256(convert_to(email, 'UTF8')) from account;

create function account_email_claim_sync() returns trigger
language plpgsql as $$
begin
    if TG_OP = 'DELETE' then
        delete from account_email_claim
            where email_digest = sha256(convert_to(OLD.email, 'UTF8'))
              and retired_at is null;
        return OLD;
    end if;

    if TG_OP = 'UPDATE' then
        if NEW.email = OLD.email then
            return NEW;
        end if;
        update account_email_claim set retired_at = current_timestamp
            where email_digest = sha256(convert_to(OLD.email, 'UTF8'))
              and retired_at is null;
        if not found then
            raise exception 'Missing active email claim';
        end if;
    end if;

    insert into account_email_claim (email_digest)
        values (sha256(convert_to(NEW.email, 'UTF8')))
        on conflict do nothing;
    if not found then
        -- Keep the N-1 application's existing unique constraint error contract.
        raise exception using
            errcode = '23505',
            constraint = 'account_email_uk',
            message = 'duplicate key value violates unique constraint "account_email_uk"';
    end if;
    return NEW;
end;
$$;

create trigger account_email_claim_sync
    after insert or update of email or delete on account
    for each row execute function account_email_claim_sync();
