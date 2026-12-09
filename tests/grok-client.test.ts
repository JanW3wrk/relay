import { describe, expect, it, vi } from "vitest";
import { resolveConfig } from "../src/config.js";
import { createLiveClient } from "../src/grok/client.js";
import { researchBriefSchema } from "../src/schema.js";

const config = resolveConfig({
  XAI_API_KEY: "test-key",
  XAI_MODEL: "grok-4.7",
  GROK_MODE: "live",
  DATABASE_URL: ":memory:",
});

describe("live Grok client", () => {
  it("posts tool calls to the Responses API and then reads structured JSON", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async (input, init) => {
      const body = JSON.parse(String(init?.body));
      if (!body.previous_response_id) {
        expect(String(input)).toBe("https://api.x.ai/v1/responses");
        expect((init?.headers as Record<string, string>).Authorization).toBe("Bearer test-key");
        expect(body.model).toBe("grok-4.7");
        expect(body.tools[0]).toMatchObject({ type: "function", name: "read_prospect_dossier", strict: true });
        expect(body.text.format).toMatchObject({ type: "json_schema", name: "research_brief", strict: true });
        expect(JSON.stringify(body)).not.toContain("test-key");
        return jsonResponse({
          id: "resp_1",
          output: [
            {
              type: "function_call",
              name: "read_prospect_dossier",
              call_id: "call_1",
              arguments: JSON.stringify({ prospect_id: "brack-loom" }),
            },
          ],
        });
      }
      expect(body.previous_response_id).toBe("resp_1");
      expect(body.input[0]).toMatchObject({ type: "function_call_output", call_id: "call_1" });
      return jsonResponse({
        id: "resp_2",
        output_text: JSON.stringify({
          company_summary: "A long enough company summary for the schema check in this unit test only.",
          prospect_role: "VP Partnerships at the studio.",
          likely_priorities: ["Keep the reply desk moving during critique week"],
          personalization_hooks: ["Reply desk covered by two partners", "Open role is a producer"],
          risks: ["A design studio may hear this as generic sales software"],
          recommended_angle: "Talk about the reply desk, not about a sales pipeline.",
          confidence: 0.7,
        }),
      });
    });

    const seen: string[] = [];
    const client = createLiveClient(config, fetchImpl);
    const result = await client.run({
      fixtureKey: "research:brack-loom",
      system: "Research.",
      user: "Read the dossier.",
      tools: [
        {
          name: "read_prospect_dossier",
          description: "Read a dossier.",
          parameters: { type: "object", additionalProperties: false, required: ["prospect_id"], properties: { prospect_id: { type: "string" } } },
        },
      ],
      responseSchema: { name: "research_brief", schema: researchBriefSchema },
      executeTool: async (name, args) => {
        seen.push(`${name}:${String(args.prospect_id)}`);
        return { lines: ["A dossier line."] };
      },
    });

    expect(seen).toEqual(["read_prospect_dossier:brack-loom"]);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(result.mode).toBe("live");
    expect(result.json).toMatchObject({ confidence: 0.7 });
  });

  it("returns forced tool arguments without a second request", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () =>
      jsonResponse({
        id: "resp_class",
        output: [
          {
            type: "function_call",
            name: "classify_reply",
            call_id: "call_c",
            arguments: JSON.stringify({ label: "question" }),
          },
        ],
      }),
    );
    const client = createLiveClient(config, fetchImpl);
    const result = await client.run({
      fixtureKey: "classify:mirelight",
      system: "Classify.",
      user: "A question.",
      forceTool: "classify_reply",
      tools: [
        {
          name: "classify_reply",
          description: "Classify.",
          parameters: { type: "object", additionalProperties: false, required: ["label"], properties: { label: { type: "string" } } },
        },
      ],
      executeTool: async () => ({ accepted: true }),
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const body = JSON.parse(String(fetchImpl.mock.calls[0]?.[1]?.body));
    expect(body.tool_choice).toEqual({ type: "function", name: "classify_reply" });
    expect(body.text).toBeUndefined();
    expect(result.json).toEqual({ label: "question" });
  });

  it("does not include the key in an error", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async (_input, init) => {
      expect(String(init?.body)).not.toContain("test-key");
      return new Response("nope", { status: 401 });
    });
    const client = createLiveClient(config, fetchImpl);
    await expect(client.run({ fixtureKey: "x", system: "s", user: "u" })).rejects.toThrow(/401/);
  });

  it("sends web_search as a server-side tool and records the call", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async (_input, init) => {
      const body = JSON.parse(String(init?.body));
      expect(body.tools[0]).toEqual({ type: "web_search" });
      expect(body.tools[1].type).toBe("function");
      return jsonResponse({
        id: "resp_web",
        output: [
          { type: "web_search_call", action: { query: "series a consumer apps", type: "search" } },
          { type: "message", content: [{ type: "output_text", text: "{\"ok\":true}" }] },
        ],
        output_text: "{\"ok\":true}",
      });
    });
    const client = createLiveClient(config, fetchImpl);
    const result = await client.run({
      fixtureKey: "finder:web",
      system: "Search.",
      user: "Find companies.",
      builtinTools: ["web_search"],
      tools: [
        {
          name: "save_companies",
          description: "Save companies.",
          parameters: { type: "object", additionalProperties: false, properties: {}, required: [] },
        },
      ],
    });
    expect(result.toolRounds.map((round) => round.name)).toEqual(["web_search"]);
    expect(result.toolRounds[0]?.result).toEqual({ serverSide: true });
    expect(result.json).toEqual({ ok: true });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}
