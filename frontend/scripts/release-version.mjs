/** Build identity: a malformed or absent CI revision must never be shown as verified. */
export function releaseMetadata(version, githubSha, buildRevision) {
  if (
    typeof version !== "string" ||
    !/^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/.test(version) ||
    version.trim() !== version
  ) {
    throw new Error("Invalid canonical Jausi release version");
  }
  if (buildRevision !== undefined && !/^(0|[1-9][0-9]*)$/.test(buildRevision)) {
    throw new Error("Invalid build revision");
  }
  return {
    version:
      buildRevision === undefined ? version : `${version}.${buildRevision}`,
    revision:
      typeof githubSha === "string" &&
      githubSha.length === 40 &&
      /^[0-9a-f]{40}$/.test(githubSha)
        ? githubSha.slice(0, 8)
        : null,
  };
}
