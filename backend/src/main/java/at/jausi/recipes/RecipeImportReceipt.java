package at.jausi.recipes;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.util.UUID;

@Entity
@Table(name = "recipe_import_receipt")
class RecipeImportReceipt {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "account_id", nullable = false)
    private Long accountId;

    @Column(name = "request_id", nullable = false)
    private UUID requestId;

    @Column(name = "payload_hash", nullable = false, length = 64)
    private String payloadHash;

    @Column(name = "recipe_id")
    private Long recipeId;

    protected RecipeImportReceipt() {}

    RecipeImportReceipt(long accountId, UUID requestId, String payloadHash, long recipeId) {
        this.accountId = accountId;
        this.requestId = requestId;
        this.payloadHash = payloadHash;
        this.recipeId = recipeId;
    }

    String payloadHash() {
        return payloadHash;
    }

    Long recipeId() {
        return recipeId;
    }
}
