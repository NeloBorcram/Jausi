package at.jausi.recipes;

import at.jausi.web.ApiException;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "editorial_recipe")
class CatalogRecipeDraft {
    @Id private UUID id;

    @Column(name = "author_id")
    private Long author;

    @Column(name = "de_document", columnDefinition = "text")
    private String de;

    @Column(name = "en_document", columnDefinition = "text")
    private String en;

    @Column(nullable = false, length = 16)
    private String state;

    @Column(nullable = false)
    private long revision;

    @Column(name = "reviewer_id")
    private Long reviewer;

    @Column(name = "reviewed_at")
    private Instant reviewedAt;

    @Column(name = "publisher_id")
    private Long publisher;

    @Column(name = "published_at")
    private Instant publishedAt;

    @Column(name = "archived_by")
    private Long archivedBy;

    @Column(name = "archived_at")
    private Instant archivedAt;

    protected CatalogRecipeDraft() {}

    CatalogRecipeDraft(long author, String de, String en) {
        this.id = UUID.randomUUID();
        this.author = author;
        this.de = de;
        this.en = en;
        this.state = "DRAFT";
    }

    UUID id() {
        return id;
    }

    String de() {
        return de;
    }

    String en() {
        return en;
    }

    String state() {
        return state;
    }

    long revision() {
        return revision;
    }

    void checkRevision(long expected) {
        if (revision != expected) throw ApiException.conflict("Draft changed; refresh.");
    }

    void edit(String de, String en, long expected) {
        checkRevision(expected);
        require("DRAFT");
        this.de = de;
        this.en = en;
        revision++;
    }

    void review(long actor, Instant now) {
        require("DRAFT");
        state = "IN_REVIEW";
        reviewer = actor;
        reviewedAt = now;
        revision++;
    }

    void returnToDraft() {
        require("IN_REVIEW");
        state = "DRAFT";
        reviewer = null;
        reviewedAt = null;
        revision++;
    }

    void publish(long actor, Instant now) {
        require("IN_REVIEW");
        state = "PUBLISHED";
        publisher = actor;
        publishedAt = now;
        revision++;
    }

    void archive(long actor, Instant now) {
        require("PUBLISHED");
        state = "ARCHIVED";
        archivedBy = actor;
        archivedAt = now;
        revision++;
    }

    private void require(String expected) {
        if (!expected.equals(state)) throw ApiException.conflict("Invalid draft transition.");
    }
}
