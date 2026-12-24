package at.jausi.account;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "account_preferences")
class AccountPreferences {
    @Id
    @Column(name = "account_id")
    private Long accountId;

    @Column(length = 16)
    private String diet;

    @Column(name = "preferred_cooking_minutes")
    private Integer preferredCookingMinutes;

    @Column(name = "preferred_servings")
    private Integer preferredServings;

    protected AccountPreferences() {}

    AccountPreferences(
            long accountId,
            String diet,
            Integer preferredCookingMinutes,
            Integer preferredServings) {
        this.accountId = accountId;
        this.diet = diet;
        this.preferredCookingMinutes = preferredCookingMinutes;
        this.preferredServings = preferredServings;
    }

    String diet() {
        return diet;
    }

    Integer preferredCookingMinutes() {
        return preferredCookingMinutes;
    }

    Integer preferredServings() {
        return preferredServings;
    }
}
