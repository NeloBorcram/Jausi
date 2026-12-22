alter table account alter column password_hash drop not null;
alter table account add column oidc_issuer varchar(512);
alter table account add column oidc_subject varchar(255);
alter table account add constraint account_oidc_uk unique (oidc_issuer, oidc_subject);
alter table account add constraint account_identity_ck check (
    (oidc_issuer is null and oidc_subject is null and password_hash is not null)
    or (oidc_issuer is not null and oidc_subject is not null and password_hash is null)
);
