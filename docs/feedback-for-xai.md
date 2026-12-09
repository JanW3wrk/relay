# Feedback for xAI

These notes are from building Relay against the public docs and a local client. This environment did not have an `XAI_API_KEY`, so nothing below is a measured live call. Where I have not seen a response body, I say so.

## What was clear

- The current path is `POST https://api.x.ai/v1/responses` with `grok-4.7` (an unverified placeholder id that has not been checked against xAI's current model list; set `XAI_MODEL`). The docs treat Chat Completions as legacy. Relay uses the Responses API only.
- Structured outputs are `text.format = { type: "json_schema", name, schema, strict: true }`. The examples show the model returning that JSON as `output_text` or message content.
- Custom tools use a flat tool object: `{ type: "function", name, description, parameters, strict: true }`. The docs say strict is implicit. Forcing one tool is `tool_choice: { type: "function", name }`.
- Continuing a tool loop uses `previous_response_id` and `function_call_output` items. That is what the client implements, and the unit test locks the request shape.
- `web_search` and `x_search` are `{ type: "web_search" }` and `{ type: "x_search" }`. The docs say they run on xAI servers. A `web_search_call` item is how the response describes the search. The docs also say X search can show up as a `custom_tool_call` whose output is not included. Relay records the call name and does not pretend it executed the search locally.
- Voice is a separate surface: `POST /v1/tts` with `text`, `voice_id`, and `language`, and `wss://api.x.ai/v1/realtime?model=grok-voice-latest` for speech-to-speech. Relay's voice path is a call-prep brief plus an optional TTS request behind `XAI_VOICE=1`. I have not completed a TTS or realtime session from this repo.

## What was awkward

- Strict JSON schema wants `additionalProperties: false` and every property in `required`. That is workable, but a first draft of a tool schema fails until those two are set. A short error sample in the function-calling page, next to the schema, would have saved a round trip through the OpenAI strict-mode rules.
- Server-side search and client-side function calls share the `tools` array but not the result loop. The docs explain the split. A single response example that contains both a `web_search_call` and a later `function_call` would make the client loop obvious. I wrote the client to record search calls and only send `function_call_output` for functions. I have not confirmed that mixed response on a live request.
- `output_text` is the easy field. Some examples only show `output[].content[].text`. The client accepts both. I do not know which one a failed schema response prefers, because I have not seen a live 400 body.

## Open questions

- Does a non-streaming `responses` call that sets both `web_search` and `text.format` always return the final JSON in the same HTTP response, or can it stop on the search call and require `previous_response_id`? The cookbook examples look single-shot. Unverified here.
- For X search, is the post text available anywhere on the Responses object, or only the query the model issued? The docs say the output of the custom tool call is not returned.
- TTS returns audio bytes. Is there a JSON usage object on that response, or only the body length? I did not call it.
- The Voice realtime socket can take tools such as `web_search`. Can a server-side relay pass a prepared call brief as `conversation.item.create` and receive a short spoken follow-up without also streaming microphone audio? The event list suggests yes. Unverified here.
