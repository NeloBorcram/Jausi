package at.jausi.feature;

import java.util.Map;

/** Personal exposure choices only; never a source of roles or feature eligibility. */
interface FeaturePreferenceStore {
    Map<String, Boolean> read(long accountId);

    void write(long accountId, String feature, boolean enabled);
}
