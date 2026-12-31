package at.jausi.account;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "personal_access_token_role_policy")
class PersonalAccessTokenRolePolicyRow {
    @Id private Integer id;

    @Column(name = "enabled_roles", nullable = false, length = 64)
    private String enabledRoles;

    @Column(nullable = false)
    private long revision;

    protected PersonalAccessTokenRolePolicyRow() {}
}
