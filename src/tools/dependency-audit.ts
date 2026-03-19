export interface DepStatus {
  name: string;
  currentVersion: string;
  latestVersion: string;
  isOutdated: boolean;
  isDeprecated: boolean;
  deprecationMessage: string;
  hasVulnerabilities: boolean;
  vulnerabilities: string[];
}

export interface AuditResult {
  totalDependencies: number;
  outdatedCount: number;
  deprecatedCount: number;
  vulnerableCount: number;
  dependencies: DepStatus[];
}

async function fetchLatestInfo(
  name: string,
  currentRange: string
): Promise<DepStatus> {
  const result: DepStatus = {
    name,
    currentVersion: currentRange,
    latestVersion: "",
    isOutdated: false,
    isDeprecated: false,
    deprecationMessage: "",
    hasVulnerabilities: false,
    vulnerabilities: [],
  };

  try {
    const resp = await fetch(
      `https://registry.npmjs.org/${encodeURIComponent(name)}/latest`,
      {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(10000),
      }
    );

    if (!resp.ok) return result;

    const data = (await resp.json()) as any;
    result.latestVersion = data.version ?? "";

    // Simple outdated check: strip range prefixes and compare
    const cleanCurrent = currentRange.replace(/^[\^~>=<\s]+/, "").split(" ")[0];
    if (result.latestVersion && cleanCurrent !== result.latestVersion) {
      result.isOutdated = true;
    }

    if (data.deprecated) {
      result.isDeprecated = true;
      result.deprecationMessage =
        typeof data.deprecated === "string" ? data.deprecated : "Deprecated";
    }
  } catch {
    // If fetch fails, return what we have
  }

  return result;
}

async function checkVulnerabilities(
  deps: Record<string, string>
): Promise<Map<string, string[]>> {
  const vulnMap = new Map<string, string[]>();

  try {
    // Use the npm audit bulk advisory endpoint
    const payload: Record<string, string[]> = {};
    for (const [name, version] of Object.entries(deps)) {
      const cleanVersion = version.replace(/^[\^~>=<\s]+/, "").split(" ")[0];
      payload[name] = [cleanVersion];
    }

    const resp = await fetch("https://registry.npmjs.org/-/npm/v1/security/advisories/bulk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000),
    });

    if (resp.ok) {
      const data = (await resp.json()) as Record<string, any[]>;
      for (const [pkgName, advisories] of Object.entries(data)) {
        if (Array.isArray(advisories) && advisories.length > 0) {
          vulnMap.set(
            pkgName,
            advisories.map(
              (a: any) =>
                `${a.severity ?? "unknown"}: ${a.title ?? "No title"} (${a.url ?? ""})`
            )
          );
        }
      }
    }
  } catch {
    // Vulnerability check is best-effort
  }

  return vulnMap;
}

export async function dependencyAudit(
  packageJsonContent: string
): Promise<AuditResult> {
  let parsed: any;
  try {
    parsed = JSON.parse(packageJsonContent);
  } catch {
    throw new Error("Invalid package.json: could not parse JSON");
  }

  const allDeps: Record<string, string> = {
    ...(parsed.dependencies ?? {}),
    ...(parsed.devDependencies ?? {}),
  };

  const depEntries = Object.entries(allDeps);

  if (depEntries.length === 0) {
    return {
      totalDependencies: 0,
      outdatedCount: 0,
      deprecatedCount: 0,
      vulnerableCount: 0,
      dependencies: [],
    };
  }

  // Run version checks and vulnerability check in parallel
  const [depStatuses, vulnMap] = await Promise.all([
    Promise.all(
      depEntries.map(([name, version]) => fetchLatestInfo(name, version))
    ),
    checkVulnerabilities(allDeps),
  ]);

  // Merge vulnerability info
  for (const dep of depStatuses) {
    const vulns = vulnMap.get(dep.name);
    if (vulns && vulns.length > 0) {
      dep.hasVulnerabilities = true;
      dep.vulnerabilities = vulns;
    }
  }

  return {
    totalDependencies: depStatuses.length,
    outdatedCount: depStatuses.filter((d) => d.isOutdated).length,
    deprecatedCount: depStatuses.filter((d) => d.isDeprecated).length,
    vulnerableCount: depStatuses.filter((d) => d.hasVulnerabilities).length,
    dependencies: depStatuses,
  };
}
