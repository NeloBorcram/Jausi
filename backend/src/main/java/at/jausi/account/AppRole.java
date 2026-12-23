package at.jausi.account;

/** Independent application roles; no role implicitly inherits another privileged role. */
public enum AppRole {
    USER,
    OWNER,
    ADMIN,
    MODERATOR,
    DEV
}
