import type { GrokClient, GrokRequest, GrokResult, ToolRound } from "./client.js";

export type ScriptedTurn =
  | { kind: "tool_calls"; calls: { name: string; arguments: Record<string, unknown> }[] }
  | { kind: "message"; content: string };

/**
 * Replays a checked-in script of tool calls and JSON messages.
 * Tool handlers still run, so a hold_slot call really holds the demo slot.
 */
export function createScriptedClient(scripts: Record<string, ScriptedTurn[]>, model: string): GrokClient {
  return {
    mode: "demo",
    model,
    async run(request: GrokRequest): Promise<GrokResult> {
      const script = scripts[request.fixtureKey];
      if (!script) throw new Error(`No mocked Grok script for ${request.fixtureKey}.`);

      const toolRounds: ToolRound[] = [];
      let text = "";
      let json: unknown = null;
      let sawMessage = false;

      for (const turn of script) {
        if (turn.kind === "tool_calls") {
          for (const call of turn.calls) {
            const offered = new Set<string>([
              ...(request.tools ?? []).map((tool) => tool.name),
              ...(request.builtinTools ?? []),
            ]);
            if (!offered.has(call.name)) {
              throw new Error(`Script ${request.fixtureKey} called ${call.name}, but that tool was not offered.`);
            }
            if (!request.executeTool) {
              throw new Error(`Script ${request.fixtureKey} called ${call.name} with no executor.`);
            }
            const result = await request.executeTool(call.name, call.arguments);
            toolRounds.push({ name: call.name, arguments: call.arguments, result });
          }
        } else {
          sawMessage = true;
          text = turn.content;
          try {
            json = JSON.parse(turn.content);
          } catch {
            throw new Error(`Mocked response for ${request.fixtureKey} is not JSON.`);
          }
        }
      }

      if (request.forceTool) {
        const match = toolRounds.find((round) => round.name === request.forceTool);
        if (!match) throw new Error(`Mocked script ${request.fixtureKey} did not call ${request.forceTool}.`);
        return {
          json: match.arguments,
          text: JSON.stringify(match.arguments),
          toolRounds,
          model,
          mode: "demo",
        };
      }

      if (request.responseSchema && !sawMessage) {
        throw new Error(`Mocked script ${request.fixtureKey} did not return ${request.responseSchema.name}.`);
      }
      if (json === null) throw new Error(`Mocked script ${request.fixtureKey} did not return JSON.`);

      return { json, text, toolRounds, model, mode: "demo" };
    },
  };
}
