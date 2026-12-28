package at.jausi.shopping;

import jakarta.persistence.LockModeType;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

interface ShoppingListRepository extends JpaRepository<ShoppingListRow, Long> {
    Optional<ShoppingListRow> findByIdAndAccountId(long id, long accountId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<ShoppingListRow> findForUpdateByIdAndAccountId(long id, long accountId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<ShoppingListRow> findForUpdateByGuestTokenHash(String guestTokenHash);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<ShoppingListRow> findForUpdateById(long id);

    long countByAccountId(long accountId);

    long countByAccountIdAndArchivedFalse(long accountId);

    interface Summary {
        long getId();

        String getName();

        long getItemCount();

        long getCheckedCount();

        String getAccessRole();

        boolean getArchived();

        boolean getShared();

        boolean getKeepActive();
    }

    @Query(
            value =
                    """
                    select l.id, l.name, l.archived, l.keep_active as "keepActive", count(i.id) as "itemCount",
                           exists (select 1 from shopping_list_member m where m.list_id = l.id) as "shared",
                           count(i.id) filter (where i.checked) as "checkedCount",
                           case when l.account_id = :accountId then 'OWNER' else 'EDITOR' end as "accessRole"
                    from shopping_list l left join shopping_item i on i.list_id = l.id
                    where l.account_id = :accountId or exists (
                        select 1 from shopping_list_member m
                        where m.list_id = l.id and m.account_id = :accountId
                    )
                    group by l.id, l.name, l.account_id, l.archived, l.keep_active
                    order by l.id desc
                    """,
            nativeQuery = true)
    List<Summary> summaries(@Param("accountId") long accountId);

    @Query(
            value = "select exists(select 1 from shopping_list_member where list_id = :listId)",
            nativeQuery = true)
    boolean hasMembers(@Param("listId") long listId);
}
