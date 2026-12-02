package at.jausi.vorrat;

import java.io.Serializable;

/** Zusammengesetzter Schlüssel (kontoId, zutatId). */
public record VorratseintragId(Long kontoId, Long zutatId) implements Serializable {
}
