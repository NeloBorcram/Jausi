-- Optional editorial catalog; does not replace the versioned static starter catalog.
create table editorial_recipe (
    id uuid primary key,
    author_id bigint references account(id) on delete set null,
    de_document text,
    en_document text,
    state varchar(16) not null check (state in ('DRAFT', 'IN_REVIEW', 'PUBLISHED', 'ARCHIVED')),
    revision bigint not null check (revision >= 0),
    reviewer_id bigint references account(id) on delete set null,
    reviewed_at timestamptz,
    publisher_id bigint references account(id) on delete set null,
    published_at timestamptz,
    archived_by bigint references account(id) on delete set null,
    archived_at timestamptz,
    check (de_document is not null or en_document is not null)
);
create index editorial_recipe_state_ix on editorial_recipe(state);
