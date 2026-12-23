import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

export interface McpSession {
  client: Client;
  transport: StreamableHTTPClientTransport;
  close: () => Promise<void>;
}

/**
 * Connects a genuine @modelcontextprotocol/sdk Client to the remote /mcp
 * Streamable HTTP endpoint authenticated with the caller's Bearer token.
 * The AI agent calls the exact same MCP protocol that external clients
 * (Claude Desktop, Cursor, MCP Inspector) use.
 */
export async function connectMcpClient(mcpUrl: string, bearerToken: string): Promise<McpSession> {
  const transport = new StreamableHTTPClientTransport(new URL(mcpUrl), {
    requestInit: {
      headers: {
        Authorization: `Bearer ${bearerToken}`,
      },
    },
  });

  const client = new Client(
    {
      name: "twiggy-genie-agent-client",
      version: "1.0.0",
    },
    {
      capabilities: {},
    }
  );

  await client.connect(transport);

  return {
    client,
    transport,
    close: async () => {
      await client.close().catch(() => {});
    },
  };
}

export async function callMcpTool(
  session: McpSession,
  name: string,
  args: Record<string, unknown>
): Promise<{ isError: boolean; data: unknown }> {
  const result = await session.client.callTool({
    name,
    arguments: args,
  });

  const isError = Boolean(result.isError);
  if (result.structuredContent && typeof result.structuredContent === "object") {
    return { isError, data: result.structuredContent };
  }

  const textBlock = Array.isArray(result.content)
    ? result.content.find((c): c is { type: "text"; text: string } => c.type === "text")
    : undefined;

  if (textBlock) {
    try {
      return { isError, data: JSON.parse(textBlock.text) };
    } catch {
      return { isError, data: { text: textBlock.text } };
    }
  }

  return { isError, data: result };
}
