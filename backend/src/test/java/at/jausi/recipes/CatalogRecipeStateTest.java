package at.jausi.recipes;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import at.jausi.web.ApiException;
import java.time.Instant;
import org.junit.jupiter.api.Test;

class CatalogRecipeStateTest {
    @Test
    void stateMachinePreventsDirectPublishingAndEditsAfterReview() {
        var draft = new CatalogRecipeDraft(1, "{}", null);
        assertThat(draft.state()).isEqualTo("DRAFT");
        assertThatThrownBy(() -> draft.publish(2, Instant.EPOCH)).isInstanceOf(ApiException.class);
        draft.review(1, Instant.EPOCH);
        assertThat(draft.state()).isEqualTo("IN_REVIEW");
        assertThatThrownBy(() -> draft.edit("{}", "{}", 1)).isInstanceOf(ApiException.class);
        draft.publish(2, Instant.EPOCH);
        assertThat(draft.state()).isEqualTo("PUBLISHED");
        draft.archive(2, Instant.EPOCH);
        assertThat(draft.state()).isEqualTo("ARCHIVED");
        assertThat(draft.revision()).isEqualTo(3);
    }

    @Test
    void staleRevisionAndInvalidTransitionsAreRejected() {
        var draft = new CatalogRecipeDraft(1, "{}", null);
        draft.edit("{}", "{}", 0);
        assertThatThrownBy(() -> draft.edit("{}", "{}", 0)).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> draft.archive(2, Instant.EPOCH)).isInstanceOf(ApiException.class);
    }
}
