package at.jausi.account;

/** Server response only; account identity is never accepted from a request. */
record AccountResponse(String email, String avatar, String accountId) {
    static AccountResponse of(Account account) {
        return new AccountResponse(
                account.getEmail(), account.getAvatar(), account.getId().toString());
    }
}
