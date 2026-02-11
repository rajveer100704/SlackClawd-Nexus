/**
 * MCP Tool Converter
 * 
 * Converts MCP tool definitions to OpenAI function call format.
 * This allows the LLM to see and use MCP tools alongside Slack tools.
 * 
 * MCP Tool Format:
 * {
 *   name: "create_issue",
 *   description: "Create a GitHub issue",
 *   inputSchema: {
 *     type: "object",
 *     properties: { ... },
 *     required: [...]
 *   }
 * }
 * 
 * OpenAI Function Format:
 * {
 *   type: "function",
 *   function: {
 *     name: "github_create_issue",
 *     description: "Create a GitHub issue",
 *     parameters: {
 *       type: "object",
 *       properties: { ... },
 *       required: [...]
 *     }
 *   }
 * }
 */

import OpenAI from 'openai';
import { MCPTool } from './client.js';

/**
 * Convert a single MCP tool to OpenAI function format.
 */
export function mcpToolToOpenAI(
  tool: MCPTool & { serverName: string }
): OpenAI.Chat.ChatCompletionTool {
  return {
    type: 'function',
    function: {
      name: tool.name, // Already prefixed with server name
      description: formatDescription(tool.description, tool.serverName),
      parameters: tool.inputSchema || {
        type: 'object',
        properties: {},
      },
    },
  };
}

/**
 * Convert a single MCP tool to Gemini FunctionDeclaration format.
 */
export function mcpToolToGemini(
  tool: MCPTool & { serverName: string }
): any { // function_declarations item
  return {
    name: tool.name,
    description: formatDescription(tool.description, tool.serverName),
    parameters: cleanGeminiSchema(tool.inputSchema),
  };
}

/**
 * Sanitize JSON schema for Gemini.
 * Gemini requires specific fields and types.
 */
function cleanGeminiSchema(schema: any): any {
  if (!schema || typeof schema !== 'object') {
    return { type: 'object', properties: {} };
  }

  const clean: any = { ...schema };

  // Remove unsupported fields immediately
  delete clean.$schema;
  delete clean.$defs;
  delete clean.definitions;
  delete clean.title;
  delete clean.default;
  delete clean.additionalProperties;

  // Handle complex types by simplification
  if (clean.oneOf || clean.anyOf || clean.allOf || clean.not) {
    delete clean.oneOf;
    delete clean.anyOf;
    delete clean.allOf;
    delete clean.not;
    // Default to object with loose validation
    if (!clean.type) clean.type = 'object';
  }

  // Handle $ref by simplification (we can't resolve them easily)
  if (clean.$ref) {
    delete clean.$ref;
    if (!clean.type) clean.type = 'object';
  }

  // Ensure type is present
  if (!clean.type) {
    if (clean.properties) {
      clean.type = 'object';
    } else {
      clean.type = 'string'; // Default to string if unknown
    }
  }

  // Gemini doesn't support array types (e.g. ["string", "null"])
  if (Array.isArray(clean.type)) {
    // Pick the first non-null type
    const firstType = clean.type.find((t: string) => t !== 'null');
    clean.type = firstType || 'string';
  }

  // Handle object properties recursively
  if (clean.type === 'object') {
    if (!clean.properties) {
      clean.properties = {};
    }
    for (const key of Object.keys(clean.properties)) {
      clean.properties[key] = cleanGeminiSchema(clean.properties[key]);
    }
  }

  // Handle array items recursively
  if (clean.type === 'array' && clean.items) {
    clean.items = cleanGeminiSchema(clean.items);
  }

  return clean;
}

/**
 * Convert multiple MCP tools to OpenAI function format.
 */
export function mcpToolsToOpenAI(
  tools: Array<MCPTool & { serverName: string }>
): OpenAI.Chat.ChatCompletionTool[] {
  return tools.map(mcpToolToOpenAI);
}

/**
 * Convert multiple MCP tools to Gemini function format.
 */
export function mcpToolsToGemini(
  tools: Array<MCPTool & { serverName: string }>
): any[] {
  return tools.map(mcpToolToGemini);
}

/**
 * Format tool description with server context.
 */
function formatDescription(description: string | undefined, serverName: string): string {
  const serverLabel = serverName.charAt(0).toUpperCase() + serverName.slice(1);
  const baseDesc = description || 'No description available';
  return `[${serverLabel}] ${baseDesc}`;
}

/**
 * Format MCP tool result for display.
 */
export function formatMCPResult(result: unknown): string {
  if (!result) {
    return 'Operation completed successfully.';
  }

  // Handle MCP content array format
  if (typeof result === 'object' && 'content' in (result as Record<string, unknown>)) {
    const content = (result as { content: Array<{ type: string; text?: string }> }).content;

    if (Array.isArray(content)) {
      return content
        .filter(item => item.type === 'text' && item.text)
        .map(item => item.text)
        .join('\n\n');
    }
  }

  // Handle plain object
  if (typeof result === 'object') {
    return JSON.stringify(result, null, 2);
  }

  // Handle string
  return String(result);
}
