-- Additive, compatible with the previous version's token inserts.
alter table personal_access_token
    add column issuing_roles varchar(64) not null default 'OWNER,ADMIN';
create table personal_access_token_role_policy (
    id integer primary key check (id = 1),
    enabled_roles varchar(64) not null,
    revision bigint not null check (revision >= 0)
);
insert into personal_access_token_role_policy (id, enabled_roles, revision)
values (1, 'OWNER,ADMIN,MODERATOR', 0);
