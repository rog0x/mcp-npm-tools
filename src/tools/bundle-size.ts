export interface BundleSizeResult {
  name: string;
  version: string;
  size: number;
  gzip: number;
  dependencyCount: number;
  hasJSModule: boolean;
  hasJSNext: boolean;
  hasSideEffects: boolean;
  formattedSize: string;
  formattedGzip: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} kB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export async function bundleSize(
  packageName: string,
  version?: string
): Promise<BundleSizeResult> {
  const spec = version ? `${packageName}@${version}` : packageName;
  const url = `https://bundlephobia.com/api/size?package=${encodeURIComponent(spec)}`;

  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      "User-Agent": "mcp-npm-tools/1.0.0",
    },
    signal: AbortSignal.timeout(30000),
  });

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    if (response.status === 404) {
      throw new Error(`Package "${spec}" not found on bundlephobia`);
    }
    throw new Error(
      `Bundlephobia API error: HTTP ${response.status}${text ? ` - ${text}` : ""}`
    );
  }

  const data = (await response.json()) as any;

  return {
    name: data.name ?? packageName,
    version: data.version ?? version ?? "",
    size: data.size ?? 0,
    gzip: data.gzip ?? 0,
    dependencyCount: data.dependencyCount ?? 0,
    hasJSModule: data.hasJSModule ?? false,
    hasJSNext: data.hasJSNext ?? false,
    hasSideEffects: data.hasSideEffects !== false,
    formattedSize: formatBytes(data.size ?? 0),
    formattedGzip: formatBytes(data.gzip ?? 0),
  };
}
