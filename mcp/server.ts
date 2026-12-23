import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { createTools } from "./tools.ts";

// The same tools as Cog answers with at /mcp, for clients that would rather start a program.
// Stdout carries the MCP protocol, so never console.log here.
const cog = process.env.COG_URL ?? "http://127.0.0.1:5211";
serveStdio(() => createTools(cog));
