ALTER TABLE account_preferences
    ADD COLUMN preferred_cooking_minutes_min integer,
    ADD COLUMN preferred_cooking_minutes_max integer,
    ADD CONSTRAINT account_preferences_cooking_time_range CHECK (
        (preferred_cooking_minutes_min IS NULL AND preferred_cooking_minutes_max IS NULL)
        OR (
            preferred_cooking_minutes_min IS NOT NULL
            AND preferred_cooking_minutes_max IS NOT NULL
            AND preferred_cooking_minutes_min BETWEEN 1 AND 240
            AND preferred_cooking_minutes_max BETWEEN preferred_cooking_minutes_min AND 240
        )
    );
