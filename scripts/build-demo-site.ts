// Builds a static, read-only snapshot of the Relay demo UI for GitHub Pages.
// It boots the real app in demo mode with READ_ONLY_DEMO=1 and no keys, copies the
// pages it serves, and writes them to site/. Nothing here reaches the network.
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { startServer } from "../src/server.js";

const out = path.resolve(process.argv[2] ?? "site");
const repoUrl = "https://github.com/JanW3wrk/relay";
const videoUrl = `${repoUrl}/releases/download/v1.1.0/relay-demo-narrated.mp4`;

const env: NodeJS.ProcessEnv = {
  READ_ONLY_DEMO: "1",
  GROK_MODE: "demo",
  DATABASE_URL: ":memory:",
  PATH: process.env.PATH,
};

const server = await startServer({ port: 0, host: "127.0.0.1", env, forceDemo: true });

async function get(route: string): Promise<string> {
  const response = await fetch(`${server.url}${route}`);
  if (!response.ok) throw new Error(`${route} returned ${response.status}`);
  return response.text();
}

try {
  const health = JSON.parse(await get("/api/health")) as { mode: string; readOnly: boolean };
  if (health.mode !== "demo" || health.readOnly !== true) throw new Error("The snapshot must come from a read-only demo.");

  let html = await get("/");
  let js = await get("/app.js");
  const css = await get("/styles.css");
  const icon = await get("/favicon.svg");
  const csv = await get("/api/export/leads.csv");

  // Project Pages live under /relay/, so every asset path has to be relative.
  html = html
    .replace('href="/favicon.svg"', 'href="favicon.svg"')
    .replace('href="/styles.css"', 'href="styles.css"')
    .replace('<script src="/app.js"></script>', `${shim()}\n    <script src="app.js"></script>`)
    .replace("<title>Relay · Grok SDR</title>", "<title>Relay demo (read-only snapshot)</title>")
    .replace('<p class="notice" id="notice"></p>', `${banner()}\n      <p class="notice" id="notice"></p>`);
  js = js.replace('href="/api/export/leads.csv"', 'href="leads.csv"');

  if (html.includes('"/app.js"') || html.includes('"/styles.css"')) throw new Error("An absolute asset path is left in index.html.");
  if (/(sk-|xai-)[A-Za-z0-9]{16,}/.test(html + js + csv)) throw new Error("Something that looks like a key is in the snapshot.");

  await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });
  await writeFile(path.join(out, "index.html"), html);
  await writeFile(path.join(out, "app.js"), js);
  await writeFile(path.join(out, "styles.css"), css);
  await writeFile(path.join(out, "favicon.svg"), icon);
  await writeFile(path.join(out, "leads.csv"), csv);
  await writeFile(path.join(out, ".nojekyll"), "");
  console.log(`Wrote static demo to ${out}`);
} finally {
  await server.close();
}

function banner(): string {
  return `<p class="notice" style="border:1px solid var(--accent);padding:8px 12px;border-radius:8px">Read-only snapshot of Relay in demo mode. Fictional people and companies. No server, no keys, no Grok calls, and nothing can be sent or changed. <a href="${repoUrl}">Source</a> · <a href="${videoUrl}">Narrated walkthrough (MP4)</a></p>`;
}

// There is no server behind this page. Reads fail loudly and every write gets the same 403 the real read-only server returns.
function shim(): string {
  return `<script>
      window.fetch = function (url, options) {
        var method = ((options && options.method) || "GET").toUpperCase();
        if (method !== "GET" && method !== "HEAD") {
          return Promise.resolve(new Response(JSON.stringify({ error: "Read-only demo. This is a static snapshot, so nothing is sent or changed." }), { status: 403, headers: { "Content-Type": "application/json" } }));
        }
        return Promise.reject(new Error("Static snapshot: there is no server to call."));
      };
    </script>`;
}
