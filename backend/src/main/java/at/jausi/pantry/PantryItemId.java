package at.jausi.pantry;

import java.io.Serializable;

/** Composite key (accountId, ingredientId). */
public record PantryItemId(Long accountId, Long ingredientId) implements Serializable {
}
