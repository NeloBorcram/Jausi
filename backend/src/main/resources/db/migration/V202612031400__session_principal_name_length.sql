-- E-mail addresses may have up to 254 characters; the session index stores the e-mail as principal name (#34).
alter table spring_session alter column principal_name type varchar(254);
