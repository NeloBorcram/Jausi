package at.jausi.household;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "household")
class HouseholdRow {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "owner_account_id", nullable = false, updatable = false)
    private long ownerAccountId;

    @Column(nullable = false, length = 100)
    private String name;

    protected HouseholdRow() {}

    HouseholdRow(long ownerAccountId, String name) {
        this.ownerAccountId = ownerAccountId;
        this.name = name;
    }

    long id() {
        return id;
    }

    long owner() {
        return ownerAccountId;
    }

    String name() {
        return name;
    }

    void rename(String name) {
        this.name = name;
    }
}
