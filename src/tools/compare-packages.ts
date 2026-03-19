export interface PackageComparison {
  name: string;
  version: string;
  description: string;
  weeklyDownloads: number;
  bundleSizeBytes: number | null;
  bundleGzipBytes: number | null;
  dependencyCount: number;
  lastPublish: string;
  license: string;
  githubStars: number | null;
  repository: string;
}

export interface CompareResult {
  packages: PackageComparison[];
  summary: {
    mostDownloaded: string;
    smallest: string;
    fewestDependencies: string;
    mostRecentlyUpdated: string;
  };
}

async function fetchPackageComparison(
  name: string
): Promise<PackageComparison> {
  const result: PackageComparison = {
    name,
    version: "",
    description: "",
    weeklyDownloads: 0,
    bundleSizeBytes: null,
    bundleGzipBytes: null,
    dependencyCount: 0,
    lastPublish: "",
    license: "",
    githubStars: null,
    repository: "",
  };

  // Fetch registry info, downloads, and bundle size in parallel
  const [regResp, dlResp, bundleResp] = await Promise.all([
    fetch(`https://registry.npmjs.org/${encodeURIComponent(name)}/latest`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(10000),
    }).catch(() => null),
    fetch(
      `https://api.npmjs.org/downloads/point/last-week/${encodeURIComponent(name)}`,
      { signal: AbortSignal.timeout(10000) }
    ).catch(() => null),
    fetch(
      `https://bundlephobia.com/api/size?package=${encodeURIComponent(name)}`,
      {
        headers: { "User-Agent": "mcp-npm-tools/1.0.0" },
        signal: AbortSignal.timeout(30000),
      }
    ).catch(() => null),
  ]);

  // Parse registry data
  if (regResp && regResp.ok) {
    const reg = (await regResp.json()) as any;
    result.version = reg.version ?? "";
    result.description = reg.description ?? "";
    result.license = reg.license ?? "";
    result.dependencyCount = Object.keys(reg.dependencies ?? {}).length;

    // Extract repo URL
    const repo = reg.repository;
    if (typeof repo === "string") {
      result.repository = repo;
    } else if (repo?.url) {
      result.repository = repo.url.replace(/^git\+/, "").replace(/\.git$/, "");
    }

    // Try to extract GitHub stars from the repo URL
    const ghMatch = result.repository.match(
      /github\.com[/:]([^/]+)\/([^/]+)/
    );
    if (ghMatch) {
      try {
        const ghResp = await fetch(
          `https://api.github.com/repos/${ghMatch[1]}/${ghMatch[2]}`,
          {
            headers: { Accept: "application/vnd.github.v3+json" },
            signal: AbortSignal.timeout(10000),
          }
        );
        if (ghResp.ok) {
          const ghData = (await ghResp.json()) as any;
          result.githubStars = ghData.stargazers_count ?? null;
        }
      } catch {
        // GitHub stars are optional
      }
    }
  }

  // Parse registry time data for last publish
  try {
    const timeResp = await fetch(
      `https://registry.npmjs.org/${encodeURIComponent(name)}`,
      {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(10000),
      }
    );
    if (timeResp.ok) {
      const fullReg = (await timeResp.json()) as any;
      const timeMap = fullReg.time ?? {};
      if (result.version && timeMap[result.version]) {
        result.lastPublish = timeMap[result.version];
      } else {
        result.lastPublish = timeMap.modified ?? "";
      }
    }
  } catch {
    // time data is optional
  }

  // Parse downloads
  if (dlResp && dlResp.ok) {
    try {
      const dlData = (await dlResp.json()) as any;
      result.weeklyDownloads = dlData.downloads ?? 0;
    } catch {
      // optional
    }
  }

  // Parse bundle size
  if (bundleResp && bundleResp.ok) {
    try {
      const bData = (await bundleResp.json()) as any;
      result.bundleSizeBytes = bData.size ?? null;
      result.bundleGzipBytes = bData.gzip ?? null;
    } catch {
      // optional
    }
  }

  return result;
}

export async function comparePackages(
  packageNames: string[]
): Promise<CompareResult> {
  if (packageNames.length < 2) {
    throw new Error("Provide at least 2 package names to compare");
  }

  if (packageNames.length > 10) {
    throw new Error("Maximum 10 packages can be compared at once");
  }

  const packages = await Promise.all(
    packageNames.map((name) => fetchPackageComparison(name))
  );

  // Compute summary
  const withDownloads = packages.filter((p) => p.weeklyDownloads > 0);
  const withSize = packages.filter((p) => p.bundleSizeBytes !== null);
  const withDeps = [...packages].sort(
    (a, b) => a.dependencyCount - b.dependencyCount
  );
  const withDate = packages
    .filter((p) => p.lastPublish)
    .sort(
      (a, b) =>
        new Date(b.lastPublish).getTime() - new Date(a.lastPublish).getTime()
    );

  const mostDownloaded =
    withDownloads.length > 0
      ? withDownloads.sort(
          (a, b) => b.weeklyDownloads - a.weeklyDownloads
        )[0].name
      : "N/A";

  const smallest =
    withSize.length > 0
      ? withSize.sort(
          (a, b) => (a.bundleSizeBytes ?? 0) - (b.bundleSizeBytes ?? 0)
        )[0].name
      : "N/A";

  return {
    packages,
    summary: {
      mostDownloaded,
      smallest,
      fewestDependencies: withDeps[0]?.name ?? "N/A",
      mostRecentlyUpdated: withDate[0]?.name ?? "N/A",
    },
  };
}
