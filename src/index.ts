#!/usr/bin/env node

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { packageSearch } from "./tools/package-search.js";
import { packageInfo } from "./tools/package-info.js";
import { dependencyAudit } from "./tools/dependency-audit.js";
import { bundleSize } from "./tools/bundle-size.js";
import { comparePackages } from "./tools/compare-packages.js";

const server = new Server(
  {
    name: "mcp-npm-tools",
    version: "1.0.0",
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

// List available tools
server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: "npm_search",
      description:
        "Search the npm registry for packages by keyword. Returns name, description, version, weekly downloads, and last publish date for each result.",
      inputSchema: {
        type: "object" as const,
        properties: {
          keyword: {
            type: "string",
            description: "Search keyword or phrase",
          },
          limit: {
            type: "number",
            description: "Max results to return (default: 10, max: 50)",
          },
        },
        required: ["keyword"],
      },
    },
    {
      name: "npm_package_info",
      description:
        "Get detailed information about an npm package: all versions, dependencies, maintainers, repository, license, size, npm score, and weekly downloads.",
      inputSchema: {
        type: "object" as const,
        properties: {
          package_name: {
            type: "string",
            description: "Exact npm package name (e.g. 'express', '@types/node')",
          },
        },
        required: ["package_name"],
      },
    },
    {
      name: "npm_dependency_audit",
      description:
        "Analyze a package.json to find outdated dependencies (compare installed vs latest), deprecated packages, and known security vulnerabilities.",
      inputSchema: {
        type: "object" as const,
        properties: {
          package_json: {
            type: "string",
            description: "The full contents of a package.json file as a string",
          },
        },
        required: ["package_json"],
      },
    },
    {
      name: "npm_bundle_size",
      description:
        "Estimate the bundle size of an npm package using the Bundlephobia API. Returns minified size, gzipped size, and dependency count.",
      inputSchema: {
        type: "object" as const,
        properties: {
          package_name: {
            type: "string",
            description: "npm package name (e.g. 'lodash')",
          },
          version: {
            type: "string",
            description: "Specific version to check (optional, defaults to latest)",
          },
        },
        required: ["package_name"],
      },
    },
    {
      name: "npm_compare_packages",
      description:
        "Compare 2 or more npm packages side by side: weekly downloads, bundle size, dependency count, last update, GitHub stars, and license.",
      inputSchema: {
        type: "object" as const,
        properties: {
          packages: {
            type: "array",
            items: { type: "string" },
            description:
              "Array of package names to compare (min 2, max 10)",
          },
        },
        required: ["packages"],
      },
    },
  ],
}));

// Handle tool calls
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  try {
    switch (name) {
      case "npm_search": {
        const limit = Math.min((args?.limit as number) || 10, 50);
        const results = await packageSearch(args?.keyword as string, limit);
        return {
          content: [{ type: "text", text: JSON.stringify(results, null, 2) }],
        };
      }

      case "npm_package_info": {
        const result = await packageInfo(args?.package_name as string);
        return {
          content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
        };
      }

      case "npm_dependency_audit": {
        const result = await dependencyAudit(args?.package_json as string);
        return {
          content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
        };
      }

      case "npm_bundle_size": {
        const result = await bundleSize(
          args?.package_name as string,
          args?.version as string | undefined
        );
        return {
          content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
        };
      }

      case "npm_compare_packages": {
        const packages = args?.packages as string[];
        if (!packages || packages.length < 2) {
          throw new Error("Provide at least 2 package names to compare");
        }
        const result = await comparePackages(packages);
        return {
          content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
        };
      }

      default:
        throw new Error(`Unknown tool: ${name}`);
    }
  } catch (error: any) {
    return {
      content: [{ type: "text", text: `Error: ${error.message}` }],
      isError: true,
    };
  }
});

// Start server
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("MCP npm Tools server running on stdio");
}

main().catch(console.error);
