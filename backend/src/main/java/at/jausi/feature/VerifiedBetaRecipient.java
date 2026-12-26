package at.jausi.feature;

import java.util.Optional;

/** Resolve only a currently verified, enabled recipient from an authoritative identity source. */
public interface VerifiedBetaRecipient {
    Optional<String> find(long accountId);
}
