package at.jausi.pantry;

import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Public pantry boundary for explicitly received shopping items; no inferred quantities. */
@Service
public class PantryReceipt {
    private final PantryService pantry;

    PantryReceipt(PantryService pantry) {
        this.pantry = pantry;
    }

    @Transactional
    public void restore(long accountId, List<Long> ingredientIds) {
        for (long ingredientId : ingredientIds) {
            pantry.add(accountId, ingredientId);
        }
    }
}
