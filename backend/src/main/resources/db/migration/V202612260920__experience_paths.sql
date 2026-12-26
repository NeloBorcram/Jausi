-- Extend only the fixed key allowlist; prior state and history remain intact.
alter table experience_flag drop constraint experience_flag_feature_key_check;
alter table experience_flag add constraint experience_flag_feature_key_check
    check (feature_key in ('preference-wizard', 'starter-catalog', 'starter-variants',
        'starter-pantry-matching', 'pantry-quick-start'));

insert into experience_flag (feature_key, audience, revision, enabled_at) values
    ('starter-catalog', 'NONE', 0, null),
    ('starter-variants', 'NONE', 0, null),
    ('starter-pantry-matching', 'NONE', 0, null),
    ('pantry-quick-start', 'NONE', 0, null);
