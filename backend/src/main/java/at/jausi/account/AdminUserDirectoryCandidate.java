package at.jausi.account;

/** Local projection used only to bind a directory target to its verified identity. */
record AdminUserDirectoryCandidate(long accountId, String email, String subject) {}
