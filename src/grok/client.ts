import type { AppConfig } from "../config.js";
import type { JsonSchema } from "../schema.js";

/**
 * Thin client for the xAI Responses API (OpenAI-compatible).
 * POST {baseUrl}/responses with model grok-4.7 by default.
 *
 * Structured outputs: text.format = { type: "json_schema", name, schema, strict: true }.
 * Function tools use the Responses API shape. xAI treats tool arguments as strict.
 * Docs: https://docs.x.ai/developers/model-capabilities/text/structured-outputs
 *       https://docs.x.ai/developers/tools/function-calling
 */

export interface ToolSpec {
  name: string;
  description: string;
  parameters: JsonSchema;
}

export type BuiltinTool = "web_search" | "x_search";

export interface GrokRequest {
  /** Key into the mocked script when mode is demo. Ignored live. */
  fixtureKey: string;
  system: string;
  user: string;
  tools?: ToolSpec[];
  /**
   * Server-side Grok tools. Live mode sends them as `{ type: "web_search" }`
   * or `{ type: "x_search" }` and xAI runs them. Demo mode replays the calls.
   */
  builtinTools?: BuiltinTool[];
  /** Force this function on the first turn. The tool arguments become result.json. */
  forceTool?: string;
  responseSchema?: { name: string; schema: JsonSchema };
  executeTool?: (name: string, args: Record<string, unknown>) => Promise<unknown>;
}

export interface ToolRound {
  name: string;
  arguments: Record<string, unknown>;
  result: unknown;
}

export interface GrokResult {
  json: unknown;
  text: string;
  toolRounds: ToolRound[];
  model: string;
  mode: "demo" | "live";
}

export interface GrokClient {
  readonly mode: "demo" | "live";
  readonly model: string;
  run(request: GrokRequest): Promise<GrokResult>;
}

interface FunctionCallItem {
  name: string;
  arguments: string;
  callId: string;
}

type FetchImpl = typeof fetch;

export function createLiveClient(config: AppConfig, fetchImpl: FetchImpl = fetch): GrokClient {
  if (!config.apiKey) {
    throw new Error("XAI_API_KEY is required for live mode.");
  }

  return {
    mode: "live",
    model: config.model,
    async run(request) {
      let previousId: string | undefined;
      let input: unknown[] = [
        { role: "system", content: request.system },
        { role: "user", content: request.user },
      ];
      const toolRounds: ToolRound[] = [];

      for (let round = 0; round < 6; round += 1) {
        const body: Record<string, unknown> = {
          model: config.model,
          input,
        };
        if (previousId) body.previous_response_id = previousId;
        const tools = [
          ...(request.builtinTools ?? []).map((type) => ({ type })),
          ...(request.tools ?? []).map((tool) => ({
            type: "function",
            name: tool.name,
            description: tool.description,
            parameters: tool.parameters,
            strict: true,
          })),
        ];
        if (tools.length) body.tools = tools;
        if (request.forceTool && round === 0) {
          body.tool_choice = { type: "function", name: request.forceTool };
        }
        if (request.responseSchema && !request.forceTool) {
          body.text = {
            format: {
              type: "json_schema",
              name: request.responseSchema.name,
              schema: request.responseSchema.schema,
              strict: true,
            },
          };
        }

        const data = await postResponses(config, fetchImpl, body);
        previousId = typeof data.id === "string" ? data.id : previousId;
        toolRounds.push(...extractSearchTraces(data));
        const calls = extractFunctionCalls(data);

        if (calls.length === 0) {
          const text = extractText(data);
          if (!text) throw new Error(`Grok returned no text for ${request.fixtureKey}.`);
          return {
            json: parseModelJson(text),
            text,
            toolRounds,
            model: config.model,
            mode: "live",
          };
        }

        const outputs: unknown[] = [];
        for (const call of calls) {
          const args = parseArgs(call.arguments);
          if (!request.executeTool) {
            throw new Error(`Grok called ${call.name}, but this step has no tool executor.`);
          }
          const result = await request.executeTool(call.name, args);
          toolRounds.push({ name: call.name, arguments: args, result });
          outputs.push({
            type: "function_call_output",
            call_id: call.callId,
            output: JSON.stringify(result),
          });
        }

        if (request.forceTool) {
          const match = toolRounds.find((item) => item.name === request.forceTool);
          if (!match) {
            throw new Error(`Grok did not call ${request.forceTool}.`);
          }
          return {
            json: match.arguments,
            text: JSON.stringify(match.arguments),
            toolRounds,
            model: config.model,
            mode: "live",
          };
        }

        if (!previousId) {
          throw new Error("Grok tool call did not include a response id to continue from.");
        }
        input = outputs;
      }

      throw new Error(`Grok tool loop exceeded 6 rounds for ${request.fixtureKey}.`);
    },
  };
}

async function postResponses(
  config: AppConfig,
  fetchImpl: FetchImpl,
  body: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const url = `${config.baseUrl}/responses`;
  let response: Response;
  try {
    response = await fetchImpl(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(90_000),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown error";
    throw new Error(`Could not reach the Grok API at ${url}: ${message}`);
  }

  const raw = await response.text();
  if (!response.ok) {
    throw new Error(`Grok request failed (${response.status}): ${raw.slice(0, 400)}`);
  }

  let data: Record<string, unknown>;
  try {
    data = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    throw new Error("Grok returned a body that was not JSON.");
  }

  if (data.error) {
    const message =
      typeof data.error === "object" && data.error && "message" in data.error
        ? String((data.error as { message: unknown }).message)
        : "request failed";
    throw new Error(`Grok error: ${message}`);
  }

  return data;
}

function extractSearchTraces(data: Record<string, unknown>): ToolRound[] {
  const output = Array.isArray(data.output) ? data.output : [];
  const rounds: ToolRound[] = [];
  for (const item of output) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    if (record.type === "web_search_call") {
      rounds.push({
        name: "web_search",
        arguments: asArgs(record.action ?? record),
        result: { serverSide: true },
      });
    } else if (record.type === "x_search_call") {
      rounds.push({
        name: "x_search",
        arguments: asArgs(record.action ?? record),
        result: { serverSide: true },
      });
    } else if (record.type === "custom_tool_call" && typeof record.name === "string" && record.name.startsWith("x_")) {
      rounds.push({
        name: "x_search",
        arguments: asArgs(record.input ?? record.arguments ?? { name: record.name }),
        result: { serverSide: true, call: record.name },
      });
    }
  }
  return rounds;
}

function asArgs(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
    } catch {
      return { raw: value };
    }
  }
  return {};
}

function extractFunctionCalls(data: Record<string, unknown>): FunctionCallItem[] {
  const output = Array.isArray(data.output) ? data.output : [];
  const calls: FunctionCallItem[] = [];
  for (const item of output) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    if (record.type !== "function_call") continue;
    const name = typeof record.name === "string" ? record.name : "";
    const callId =
      typeof record.call_id === "string"
        ? record.call_id
        : typeof record.id === "string"
          ? record.id
          : "";
    const args = typeof record.arguments === "string" ? record.arguments : JSON.stringify(record.arguments ?? {});
    if (!name || !callId) throw new Error("Grok returned a function call without a name or call id.");
    calls.push({ name, arguments: args, callId });
  }
  return calls;
}

function extractText(data: Record<string, unknown>): string {
  if (typeof data.output_text === "string" && data.output_text.trim()) return data.output_text;
  const output = Array.isArray(data.output) ? data.output : [];
  const chunks: string[] = [];
  for (const item of output) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    if (record.type !== "message" || !Array.isArray(record.content)) continue;
    for (const part of record.content) {
      if (!part || typeof part !== "object") continue;
      const text = (part as Record<string, unknown>).text;
      if (typeof text === "string") chunks.push(text);
    }
  }
  return chunks.join("");
}

export function parseModelJson(text: string): unknown {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  return JSON.parse(trimmed);
}

function parseArgs(raw: string): Record<string, unknown> {
  const value = parseModelJson(raw);
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Tool arguments were not a JSON object.");
  }
  return value as Record<string, unknown>;
}
