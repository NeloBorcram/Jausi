-- A used-up ingredient stays in the list, so it can be ticked again after shopping (US-03).
alter table pantry_item add column used_up boolean not null default false;
