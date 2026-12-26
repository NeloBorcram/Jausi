-- The post-MVP shopping beta starts hidden even in full v0 mode.
alter table experience_flag drop constraint experience_flag_feature_key_check;
alter table experience_flag add constraint experience_flag_feature_key_check
    check (feature_key in ('preference-wizard', 'starter-catalog', 'starter-variants',
        'starter-pantry-matching', 'pantry-quick-start', 'shopping-list'));
insert into experience_flag (feature_key, audience, revision, enabled_at)
values ('shopping-list', 'NONE', 0, null);
