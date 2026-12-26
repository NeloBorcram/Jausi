package at.jausi.shopping;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import at.jausi.shopping.ShoppingQuantity.Unit;
import at.jausi.web.ApiException;
import java.math.BigDecimal;
import org.junit.jupiter.api.Test;

class ShoppingQuantityTest {
    private static BigDecimal number(String value) {
        return value == null ? null : new BigDecimal(value);
    }

    private static ShoppingQuantity quantity(String amount, Unit unit, String stock, String pack) {
        return ShoppingQuantity.of(null, number(amount), unit, number(stock), number(pack));
    }

    @Test
    void canonicalVolumeUsesOneStockSnapshotAndRoundsAfterSumming() {
        var first = quantity("1.5", Unit.L, "0.25", "0.5");
        var second = quantity("250", Unit.ML, null, null);
        assertThat(first.unit()).isEqualTo(Unit.ML);
        assertThat(first.compatible(second)).isTrue();
        var total = first.add(second);
        assertThat(total.amount()).isEqualByComparingTo("1750");
        assertThat(total.stockAmount()).isEqualByComparingTo("250");
        assertThat(total.missingAmount()).isEqualByComparingTo("1500");
        assertThat(total.packages()).isEqualTo(3L);
        var newSnapshot = total.add(quantity("250", Unit.ML, "2000", "1000"));
        assertThat(newSnapshot.missingAmount()).isZero();
        assertThat(newSnapshot.packages()).isZero();
    }

    @Test
    void unknownQuantitiesAreTrimmedAndNeverGuessedOrAddedToKnownDemand() {
        var pinch = ShoppingQuantity.of(" a pinch ", null, null, null, null);
        var same = ShoppingQuantity.of("a pinch", null, null, null, null);
        var different = ShoppingQuantity.of("two bottles", null, null, null, null);
        var known = quantity("2", Unit.COUNT, null, null);
        assertThat(pinch.quantityText()).isEqualTo("a pinch");
        assertThat(pinch.compatible(same)).isTrue();
        assertThat(pinch.add(same)).isSameAs(pinch);
        assertThat(pinch.missingAmount()).isNull();
        assertThat(pinch.packages()).isNull();
        assertThat(known.packages()).isNull();
        assertThat(pinch.compatible(different)).isFalse();
        assertThat(pinch.compatible(known)).isFalse();
        assertThatThrownBy(() -> pinch.add(known)).isInstanceOf(IllegalArgumentException.class);
        assertThat(ShoppingQuantity.of("   ", null, null, null, null).quantityText()).isNull();
    }

    @Test
    void invalidNumericAndTextInputsAreRejectedBeforeDatabaseRounding() {
        assertThatThrownBy(() -> quantity(null, Unit.G, null, null))
                .isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> quantity(null, null, "1", null)).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> quantity(null, null, null, "1")).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> quantity("1", null, null, null)).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> quantity("0", Unit.G, null, null))
                .isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> quantity("1", Unit.G, "-1", null))
                .isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> quantity("1", Unit.G, null, "0")).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> quantity("0.0001", Unit.G, null, null))
                .isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> quantity("1E+100", Unit.G, null, null))
                .isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> quantity("1000001", Unit.KG, null, null))
                .isInstanceOf(ApiException.class);
        assertThatThrownBy(() ->
                        quantity("1000000000", Unit.G, null, null)
                                .add(quantity("1", Unit.G, null, null)))
                .isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> ShoppingQuantity.of("x".repeat(101), null, null, null, null))
                .isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> ShoppingQuantity.of("a\nb", null, null, null, null))
                .isInstanceOf(ApiException.class);
    }
}
