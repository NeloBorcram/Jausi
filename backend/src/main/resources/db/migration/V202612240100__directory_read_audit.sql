-- Expand the allowed action set. Do not enable audited directory reads until the rollback
-- baseline also understands USER_DIRECTORY_READ.
alter table audit_event drop constraint audit_event_action_check;
alter table audit_event add constraint audit_event_action_check
    check (action in ('ROLE_CHANGE', 'ACCOUNT_SUSPEND', 'INVITATION_CREATE', 'AUDIT_READ', 'USER_DIRECTORY_READ'));
