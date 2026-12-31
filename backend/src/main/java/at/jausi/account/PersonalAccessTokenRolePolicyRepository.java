package at.jausi.account;

import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

/** Installation policy owned by the account module; updates use a revision compare-and-set. */
@Transactional(readOnly = true)
interface PersonalAccessTokenRolePolicyRepository
        extends Repository<PersonalAccessTokenRolePolicyRow, Integer> {
    interface Projection {
        String getEnabledRoles();

        long getRevision();
    }

    @Query(
            """
            select p.enabledRoles as enabledRoles, p.revision as revision
            from PersonalAccessTokenRolePolicyRow p where p.id = 1
            """)
    Projection read();

    @Modifying
    @Transactional
    @Query(
            """
            update PersonalAccessTokenRolePolicyRow p
            set p.enabledRoles = :roles, p.revision = p.revision + 1
            where p.id = 1 and p.revision = :revision
            """)
    int change(@Param("roles") String roles, @Param("revision") long revision);
}
