ALTER TABLE shopping_list ADD COLUMN archived boolean NOT NULL DEFAULT false;
ALTER TABLE shopping_item ADD COLUMN received boolean NOT NULL DEFAULT false;
