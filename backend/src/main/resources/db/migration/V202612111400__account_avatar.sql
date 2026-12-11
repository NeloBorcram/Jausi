-- Mascot avatar of the account (#174); null shows the initial.
alter table account add column avatar text
    constraint account_avatar_ck check (avatar in
        ('moehrchen', 'apfi', 'banani', 'beeri', 'brezi', 'broc', 'kaesi', 'peri', 'semmi'));
