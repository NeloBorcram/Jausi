-- Optional single-list check-only guest capability. Plaintext is returned once and never persisted.
alter table shopping_list add column guest_token_hash varchar(64);
alter table shopping_list add column guest_expires_at timestamp with time zone;
alter table shopping_list add constraint shopping_list_guest_pair_check check (
    (guest_token_hash is null and guest_expires_at is null)
    or (guest_token_hash is not null and guest_token_hash ~ '^[a-f0-9]{64}$'
        and guest_expires_at is not null)
);
create unique index shopping_list_guest_token_ix on shopping_list(guest_token_hash)
    where guest_token_hash is not null;

alter table experience_flag drop constraint experience_flag_feature_key_check;
alter table experience_flag add constraint experience_flag_feature_key_check
    check (feature_key in ('preference-wizard', 'starter-catalog', 'starter-variants',
        'starter-pantry-matching', 'pantry-quick-start', 'shopping-list', 'shopping-guest'));
insert into experience_flag (feature_key, audience, revision, enabled_at)
values ('shopping-guest', 'NONE', 0, null);
