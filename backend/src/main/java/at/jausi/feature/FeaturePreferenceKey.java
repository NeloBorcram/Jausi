package at.jausi.feature;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import java.io.Serializable;
import java.util.Objects;

@Embeddable
class FeaturePreferenceKey implements Serializable {
    private static final long serialVersionUID = 1L;

    @Column(name = "account_id", nullable = false)
    private Long accountId;

    @Column(name = "feature_key", nullable = false, length = 64)
    private String featureKey;

    protected FeaturePreferenceKey() {}

    @Override
    public boolean equals(Object other) {
        return this == other
                || other instanceof FeaturePreferenceKey key
                        && Objects.equals(accountId, key.accountId)
                        && Objects.equals(featureKey, key.featureKey);
    }

    @Override
    public int hashCode() {
        return Objects.hash(accountId, featureKey);
    }
}
