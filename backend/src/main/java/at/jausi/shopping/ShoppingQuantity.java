package at.jausi.shopping;

import at.jausi.web.ApiException;
import at.jausi.web.Input;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.Objects;

/**
 * Demand and optional stock snapshot in a compatible base unit. This deliberately does not guess
 * conversion factors, weights of individual ingredients or unknown recipe quantities.
 */
record ShoppingQuantity(
        String quantityText,
        BigDecimal amount,
        Unit unit,
        BigDecimal stockAmount,
        BigDecimal packSize) {
    private static final BigDecimal MAX = BigDecimal.valueOf(1_000_000_000);

    enum Unit {
        G,
        KG,
        ML,
        L,
        COUNT;

        Unit canonical() {
            return switch (this) {
                case KG -> G;
                case L -> ML;
                default -> this;
            };
        }

        BigDecimal normalize(BigDecimal value) {
            if (value == null) return null;
            return this == KG || this == L ? value.movePointRight(3) : value;
        }
    }

    static ShoppingQuantity of(
            String text, BigDecimal amount, Unit unit, BigDecimal stock, BigDecimal pack) {
        String cleaned = cleanText(text);
        if (amount == null) {
            if (unit != null) throw invalid("unit");
            if (stock != null) throw invalid("stockAmount");
            if (pack != null) throw invalid("packSize");
            return new ShoppingQuantity(cleaned, null, null, null, null);
        }
        if (unit == null) throw invalid("unit");
        BigDecimal canonicalAmount = normalize(unit, amount, false, "amount");
        BigDecimal canonicalStock = normalize(unit, stock, true, "stockAmount");
        BigDecimal canonicalPack = normalize(unit, pack, false, "packSize");
        return new ShoppingQuantity(
                null, canonicalAmount, unit.canonical(), canonicalStock, canonicalPack);
    }

    boolean compatible(ShoppingQuantity other) {
        if (unit != other.unit) return false;
        // Never combine distinct unknown quantities such as "a pinch" and "2 bottles".
        return unit != null || Objects.equals(quantityText, other.quantityText);
    }

    ShoppingQuantity add(ShoppingQuantity other) {
        if (!compatible(other)) throw new IllegalArgumentException("Incompatible quantities");
        if (amount == null) return this;
        BigDecimal total = amount.add(other.amount);
        if (total.compareTo(MAX) > 0) throw invalid("amount");
        return new ShoppingQuantity(
                null,
                total,
                unit,
                other.stockAmount == null ? stockAmount : other.stockAmount,
                other.packSize == null ? packSize : other.packSize);
    }

    BigDecimal missingAmount() {
        if (amount == null) return null;
        BigDecimal stock = stockAmount == null ? BigDecimal.ZERO : stockAmount;
        return amount.subtract(stock).max(BigDecimal.ZERO);
    }

    Long packages() {
        if (packSize == null || amount == null) return null;
        return missingAmount().divide(packSize, 0, RoundingMode.CEILING).longValueExact();
    }

    private static String cleanText(String text) {
        if (text == null) return null;
        if (text.length() > 100) throw ApiException.validation("quantityText", "TOO_LONG");
        if (Input.hasControlOrLineBreak(text)) {
            throw ApiException.validation("quantityText", "INVALID_CHARACTERS");
        }
        return text.isBlank() ? null : text.strip();
    }

    private static BigDecimal normalize(
            Unit unit, BigDecimal value, boolean allowZero, String field) {
        if (value == null) return null;
        // Check the scale before moving any decimal points. This bounds enormous exponents and
        // prevents database rounding (or excessive allocation) on adversarial numeric values.
        if (value.scale() > 3
                || value.scale() < -9
                || value.signum() < 0
                || (!allowZero && value.signum() == 0)
                || value.compareTo(MAX) > 0) {
            throw invalid(field);
        }
        BigDecimal canonical = unit.normalize(value);
        if (canonical.compareTo(MAX) > 0) throw invalid(field);
        return canonical;
    }

    private static ApiException invalid(String field) {
        return ApiException.validation(field, "INVALID");
    }
}
