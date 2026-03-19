export interface PackageInfo {
  name: string;
  description: string;
  latestVersion: string;
  allVersions: string[];
  license: string;
  homepage: string;
  repository: string;
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
  maintainers: Array<{ name: string; email: string }>;
  keywords: string[];
  created: string;
  lastModified: string;
  unpackedSize: number | null;
  fileCount: number | null;
  npmScore: {
    final: number;
    quality: number;
    popularity: number;
    maintenance: number;
  } | null;
  weeklyDownloads: number;
  deprecated: string | null;
}

export async function packageInfo(packageName: string): Promise<PackageInfo> {
  // Fetch registry data and search score in parallel
  const [registryResp, scoreResp, downloadsResp] = await Promise.all([
    fetch(`https://registry.npmjs.org/${encodeURIComponent(packageName)}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(15000),
    }),
    fetch(
      `https://registry.npmjs.org/-/v1/search?text=${encodeURIComponent(packageName)}&size=1`,
      {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(10000),
      }
    ).catch(() => null),
    fetch(
      `https://api.npmjs.org/downloads/point/last-week/${encodeURIComponent(packageName)}`,
      { signal: AbortSignal.timeout(10000) }
    ).catch(() => null),
  ]);

  if (!registryResp.ok) {
    throw new Error(
      registryResp.status === 404
        ? `Package "${packageName}" not found on npm`
        : `npm registry error: HTTP ${registryResp.status}`
    );
  }

  const reg = (await registryResp.json()) as any;
  const latestTag = reg["dist-tags"]?.latest ?? "";
  const latestData = reg.versions?.[latestTag] ?? {};
  const allVersions = Object.keys(reg.versions ?? {});
  const timeMap = reg.time ?? {};

  // Extract repository URL
  let repoUrl = "";
  const repo = latestData.repository ?? reg.repository;
  if (typeof repo === "string") {
    repoUrl = repo;
  } else if (repo?.url) {
    repoUrl = repo.url.replace(/^git\+/, "").replace(/\.git$/, "");
  }

  // npm score
  let npmScore: PackageInfo["npmScore"] = null;
  if (scoreResp && scoreResp.ok) {
    try {
      const scoreData = (await scoreResp.json()) as any;
      const obj = scoreData.objects?.[0];
      if (obj && obj.package?.name === packageName) {
        const s = obj.score;
        npmScore = {
          final: s?.final ?? 0,
          quality: s?.detail?.quality ?? 0,
          popularity: s?.detail?.popularity ?? 0,
          maintenance: s?.detail?.maintenance ?? 0,
        };
      }
    } catch {
      // score is optional
    }
  }

  // Downloads
  let weeklyDownloads = 0;
  if (downloadsResp && downloadsResp.ok) {
    try {
      const dlData = (await downloadsResp.json()) as any;
      weeklyDownloads = dlData.downloads ?? 0;
    } catch {
      // downloads are optional
    }
  }

  // Size info from dist
  const dist = latestData.dist ?? {};

  return {
    name: reg.name ?? packageName,
    description: reg.description ?? "",
    latestVersion: latestTag,
    allVersions,
    license: latestData.license ?? reg.license ?? "",
    homepage: latestData.homepage ?? reg.homepage ?? "",
    repository: repoUrl,
    dependencies: latestData.dependencies ?? {},
    devDependencies: latestData.devDependencies ?? {},
    maintainers: (reg.maintainers ?? []).map((m: any) => ({
      name: m.name ?? "",
      email: m.email ?? "",
    })),
    keywords: latestData.keywords ?? reg.keywords ?? [],
    created: timeMap.created ?? "",
    lastModified: timeMap.modified ?? "",
    unpackedSize: dist.unpackedSize ?? null,
    fileCount: dist.fileCount ?? null,
    npmScore,
    weeklyDownloads,
    deprecated: latestData.deprecated ?? null,
  };
}
