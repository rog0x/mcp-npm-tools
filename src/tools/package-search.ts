export interface PackageSearchResult {
  name: string;
  description: string;
  version: string;
  date: string;
  downloads: number;
  keywords: string[];
  publisher: string;
}

export async function packageSearch(
  keyword: string,
  limit: number = 10
): Promise<PackageSearchResult[]> {
  const encoded = encodeURIComponent(keyword);
  const url = `https://registry.npmjs.org/-/v1/search?text=${encoded}&size=${Math.min(limit, 50)}`;

  const response = await fetch(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(15000),
  });

  if (!response.ok) {
    throw new Error(`npm search failed: HTTP ${response.status}`);
  }

  const data = await response.json();
  const objects = (data as any).objects as any[];

  // Fetch download counts in parallel for all results
  const results = await Promise.all(
    objects.map(async (obj: any) => {
      const pkg = obj.package;
      let downloads = 0;
      try {
        const dlResp = await fetch(
          `https://api.npmjs.org/downloads/point/last-week/${encodeURIComponent(pkg.name)}`,
          { signal: AbortSignal.timeout(5000) }
        );
        if (dlResp.ok) {
          const dlData = (await dlResp.json()) as any;
          downloads = dlData.downloads ?? 0;
        }
      } catch {
        // download count is optional
      }

      return {
        name: pkg.name ?? "",
        description: pkg.description ?? "",
        version: pkg.version ?? "",
        date: pkg.date ?? "",
        downloads,
        keywords: pkg.keywords ?? [],
        publisher: pkg.publisher?.username ?? "",
      };
    })
  );

  return results;
}
