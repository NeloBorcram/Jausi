package at.jausi.account;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.util.List;
import java.util.Objects;

@Entity
@Table(name = "account_preferences")
class AccountPreferences {
    @Id
    @Column(name = "account_id")
    private Long accountId;

    @Column(name = "diet", length = 16)
    private String diet;

    @Column(name = "preferred_cooking_minutes")
    private Integer preferredCookingMinutes;

    @Column(name = "preferred_cooking_minutes_min")
    private Integer preferredCookingMinutesMin;

    @Column(name = "preferred_cooking_minutes_max")
    private Integer preferredCookingMinutesMax;

    @Column(name = "preferred_servings")
    private Integer preferredServings;

    @Column(name = "cooking_skill", length = 24)
    private String cookingSkill;

    @Column(name = "preferred_effort", length = 24)
    private String preferredEffort;

    @Column(name = "preferred_cuisine", length = 24)
    private String preferredCuisine;

    @Column(name = "preferred_budget", length = 24)
    private String preferredBudget;

    @Column(name = "household_size")
    private Integer householdSize;

    @Column(name = "disliked_ingredients", length = 128)
    private String dislikedIngredients;

    @Column(name = "available_equipment", length = 128)
    private String availableEquipment;

    @Column(name = "preferred_categories", length = 128)
    private String preferredCategories;

    protected AccountPreferences() {}

    AccountPreferences(long accountId, AccountPreferencesController.Preferences values) {
        this.accountId = accountId;
        this.diet = values.diet();
        this.preferredCookingMinutes = values.preferredCookingMinutes();
        this.preferredCookingMinutesMin = values.preferredCookingMinutesMin();
        this.preferredCookingMinutesMax = values.preferredCookingMinutesMax();
        this.preferredServings = values.preferredServings();
        this.cookingSkill = values.cookingSkill();
        this.preferredEffort = values.preferredEffort();
        this.preferredCuisine = values.preferredCuisine();
        this.preferredBudget = values.preferredBudget();
        this.householdSize = values.householdSize();
        this.dislikedIngredients = encode(values.dislikedIngredients());
        this.availableEquipment = encode(values.availableEquipment());
        this.preferredCategories = encode(values.preferredCategories());
    }

    AccountPreferencesController.Preferences toResponse() {
        // With an older app rolled back against the additive migration, a legacy time
        // change may leave the unknown range columns untouched. Respect the latest exact value.
        boolean hasCurrentRange =
                preferredCookingMinutesMax != null
                        && preferredCookingMinutesMin != null
                        && Objects.equals(preferredCookingMinutes, preferredCookingMinutesMax);
        return new AccountPreferencesController.Preferences(
                true,
                diet,
                preferredCookingMinutes,
                hasCurrentRange ? preferredCookingMinutesMin : preferredCookingMinutes,
                hasCurrentRange ? preferredCookingMinutesMax : preferredCookingMinutes,
                preferredServings,
                cookingSkill,
                preferredEffort,
                preferredCuisine,
                preferredBudget,
                householdSize,
                decode(dislikedIngredients),
                decode(availableEquipment),
                decode(preferredCategories));
    }

    private static String encode(List<String> codes) {
        return codes == null || codes.isEmpty() ? null : String.join(",", codes);
    }

    private static List<String> decode(String codes) {
        return codes == null ? null : List.of(codes.split(","));
    }
}
