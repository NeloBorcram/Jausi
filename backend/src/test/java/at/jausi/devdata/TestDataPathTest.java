package at.jausi.devdata;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Resolution of the test data directory: plain file-system path with fallbacks for repo root and
 * backend/.
 */
class TestDataPathTest {
    @TempDir Path root;

    @Test
    void configuredRelativePathIsResolvedAgainstWorkingDirectory() throws IOException {
        Path working = Files.createDirectories(root.resolve("backend"));
        Path configured = Files.createDirectories(root.resolve("custom/data"));

        Path result = TestDataLoader.resolveDirectory("../custom/data", working);

        assertThat(result.toRealPath()).isEqualTo(configured.toRealPath());
    }

    @Test
    void configuredAbsolutePathIsUsedAsIs() throws IOException {
        Path working = Files.createDirectories(root.resolve("work"));
        Path configured = Files.createDirectories(root.resolve("elsewhere"));

        Path result = TestDataLoader.resolveDirectory(configured.toString(), working);

        assertThat(result.toRealPath()).isEqualTo(configured.toRealPath());
    }

    @Test
    void defaultValueWorksWhenStartedFromBackendDirectory() throws IOException {
        Path working = Files.createDirectories(root.resolve("backend"));
        Path data = Files.createDirectories(root.resolve("data/test"));

        Path result = TestDataLoader.resolveDirectory("../data/test", working);

        assertThat(result.toRealPath()).isEqualTo(data.toRealPath());
    }

    @Test
    void fallsBackToDataTestWhenStartedFromRepositoryRoot() throws IOException {
        Path data = Files.createDirectories(root.resolve("data/test"));

        Path result = TestDataLoader.resolveDirectory("../data/test", root);

        assertThat(result.toRealPath()).isEqualTo(data.toRealPath());
    }

    @Test
    void fallsBackToParentDataTestWhenConfiguredDirectoryIsMissing() throws IOException {
        Path working = Files.createDirectories(root.resolve("backend"));
        Path data = Files.createDirectories(root.resolve("data/test"));

        Path result = TestDataLoader.resolveDirectory("missing/dir", working);

        assertThat(result.toRealPath()).isEqualTo(data.toRealPath());
    }

    @Test
    void dataTestInWorkingDirectoryWinsOverParentDataTest() throws IOException {
        Path working = Files.createDirectories(root.resolve("backend"));
        Path local = Files.createDirectories(working.resolve("data/test"));
        Files.createDirectories(root.resolve("data/test"));

        Path result = TestDataLoader.resolveDirectory("missing/dir", working);

        assertThat(result.toRealPath()).isEqualTo(local.toRealPath());
    }

    @Test
    void configuredDirectoryWinsOverFallbacks() throws IOException {
        Path working = Files.createDirectories(root.resolve("backend"));
        Path configured = Files.createDirectories(root.resolve("mine"));
        Files.createDirectories(root.resolve("data/test"));

        Path result = TestDataLoader.resolveDirectory(configured.toString(), working);

        assertThat(result.toRealPath()).isEqualTo(configured.toRealPath());
    }

    @Test
    void failsWithMessageNamingTriedPathsWhenNoneExists() throws IOException {
        Path working = Files.createDirectories(root.resolve("backend"));

        assertThatThrownBy(() -> TestDataLoader.resolveDirectory("nowhere/at/all", working))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("nowhere")
                .hasMessageContaining("data")
                .hasMessageContaining(working.toString());
    }

    @Test
    void aFileInsteadOfADirectoryIsNotAccepted() throws IOException {
        Path working = Files.createDirectories(root.resolve("backend"));
        Files.writeString(root.resolve("not-a-dir"), "x");

        assertThatThrownBy(() -> TestDataLoader.resolveDirectory("../not-a-dir", working))
                .isInstanceOf(IllegalStateException.class);
    }
}
