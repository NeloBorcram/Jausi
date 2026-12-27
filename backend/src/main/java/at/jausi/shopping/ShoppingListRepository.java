package at.jausi.shopping;

import jakarta.persistence.LockModeType;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

interface ShoppingListRepository extends JpaRepository<ShoppingListRow, Long> {
    Optional<ShoppingListRow> findByIdAndAccountId(long id, long accountId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<ShoppingListRow> findForUpdateByIdAndAccountId(long id, long accountId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<ShoppingListRow> findForUpdateByGuestTokenHash(String guestTokenHash);

    long countByAccountId(long accountId);

    interface Summary {
        long getId();

        String getName();

        long getItemCount();

        long getCheckedCount();
    }

    @Query(
            value =
                    """
                    select l.id, l.name, count(i.id) as "itemCount",
                           count(i.id) filter (where i.checked) as "checkedCount"
                    from shopping_list l left join shopping_item i on i.list_id = l.id
                    where l.account_id = :accountId
                    group by l.id, l.name
                    order by l.id desc
                    """,
            nativeQuery = true)
    List<Summary> summaries(@Param("accountId") long accountId);
}
