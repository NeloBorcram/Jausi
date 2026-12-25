-- N-1 offline clients still key cached data by email. A pending linked deletion
-- must not release that address for a new identity or a legacy registration.
-- Keep the existing pseudonymous claim until its separate retention approval.
create function retain_linked_deletion_email() returns trigger language plpgsql as $$
begin
    if exists (select 1 from linked_account_deletion where account_id = old.id) then
        update account_email_claim
            set retired_at = coalesce(retired_at, clock_timestamp())
            where email_digest = sha256(convert_to(old.email, 'UTF8'));
        if not found then
            raise exception 'Deletion email claim is unavailable';
        end if;
    end if;
    return old;
end;
$$;
-- Runs before the existing AFTER DELETE claim-sync trigger. That trigger removes
-- only active claims, so this retired claim survives account and request cascades.
create trigger retain_linked_deletion_email before delete on account
    for each row execute function retain_linked_deletion_email();
