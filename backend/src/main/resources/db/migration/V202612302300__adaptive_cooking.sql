ALTER TABLE recipe ADD COLUMN cooking_json text;

CREATE TABLE cooking_layout_setting (
    id integer PRIMARY KEY CHECK (id = 1),
    layout varchar(16) NOT NULL CHECK (layout IN ('ACCORDION', 'TABS', 'GUIDED')),
    revision bigint NOT NULL CHECK (revision >= 0),
    changed_by bigint REFERENCES account(id) ON DELETE SET NULL,
    changed_at timestamp with time zone
);
INSERT INTO cooking_layout_setting (id, layout, revision) VALUES (1, 'ACCORDION', 0);
