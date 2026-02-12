#!/usr/bin/env node
/**
 * MCP Proxy for Fly Agent
 *
 * Bridges Claude Desktop (stdio) to remote Fly Agent MCP server (SSE).
 *
 * Usage:
 *   FLY_API_KEY=fly_sk_xxx node index.js
 */

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { SSEClientTransport } from "@modelcontextprotocol/sdk/client/sse.js";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  ListToolsRequestSchema,
  CallToolRequestSchema,
  ListResourcesRequestSchema,
  ReadResourceRequestSchema,
  ListPromptsRequestSchema,
  GetPromptRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";

const API_KEY = process.env.FLY_API_KEY;
const FLY_ENV = process.env.FLY_ENV || "main";

// Map FLY_ENV to Cloud Run URLs (internal use only)
const ENV_URLS = {
  dev: "https://fly-agent-dev-681315111540.asia-south1.run.app/mcp/sse",
  staging: "https://fly-agent-staging-681315111540.asia-south1.run.app/mcp/sse",
  main: "https://fly-agent-main-681315111540.asia-south1.run.app/mcp/sse",
};

const MCP_URL = process.env.FLY_MCP_URL || ENV_URLS[FLY_ENV] || ENV_URLS.main;

if (!API_KEY) {
  console.error("Error: FLY_API_KEY environment variable required");
  process.exit(1);
}

// Create local stdio server
const server = new Server(
  { name: "fly-agent-proxy", version: "1.0.0" },
  { capabilities: { tools: {}, resources: {}, prompts: {} } }
);

// Remote client
let remoteClient = null;

async function connectToRemote() {
  if (remoteClient) return remoteClient;

  console.error("Connecting to remote MCP server...");

  const transport = new SSEClientTransport(new URL(MCP_URL), {
    requestInit: {
      headers: {
        "X-API-Key": API_KEY,
      },
    },
  });

  remoteClient = new Client(
    { name: "fly-agent-proxy-client", version: "1.0.0" },
    { capabilities: {} }
  );

  await remoteClient.connect(transport);
  console.error("Connected to remote MCP server:", MCP_URL);
  return remoteClient;
}

// Proxy tool listing
server.setRequestHandler(ListToolsRequestSchema, async () => {
  const client = await connectToRemote();
  return await client.listTools();
});

// Proxy tool calls
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const client = await connectToRemote();
  return await client.callTool(request.params);
});

// Proxy resource listing
server.setRequestHandler(ListResourcesRequestSchema, async () => {
  const client = await connectToRemote();
  return await client.listResources();
});

// Proxy resource reading
server.setRequestHandler(ReadResourceRequestSchema, async (request) => {
  const client = await connectToRemote();
  return await client.readResource(request.params);
});

// Proxy prompt listing
server.setRequestHandler(ListPromptsRequestSchema, async () => {
  const client = await connectToRemote();
  return await client.listPrompts();
});

// Proxy prompt getting
server.setRequestHandler(GetPromptRequestSchema, async (request) => {
  const client = await connectToRemote();
  return await client.getPrompt(request.params);
});

// Start the local stdio server
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error(`MCP proxy started - env: ${FLY_ENV}, bridging to`, MCP_URL);
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
