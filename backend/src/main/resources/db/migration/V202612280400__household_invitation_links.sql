-- Named invitation metadata is explicitly supplied; the secret remains hash-only.
alter table shopping_list_invitation add column inviter_name varchar(80);
alter table experience_flag drop constraint experience_flag_feature_key_check;
alter table experience_flag add constraint experience_flag_feature_key_check
    check (feature_key in ('preference-wizard', 'starter-catalog', 'starter-variants',
        'starter-pantry-matching', 'pantry-quick-start', 'shopping-list', 'shopping-guest', 'household'));
insert into experience_flag (feature_key, audience, revision, enabled_at)
values ('household', 'NONE', 0, null);
