package at.jausi.account;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "account_starter_copy_preference")
class StarterCopyPreference {
    @Id
    @Column(name = "account_id")
    private Long accountId;

    @Column(nullable = false, length = 6)
    private String mode;

    protected StarterCopyPreference() {}

    StarterCopyPreference(long accountId, String mode) {
        this.accountId = accountId;
        this.mode = mode;
    }

    String mode() {
        return mode;
    }
}
