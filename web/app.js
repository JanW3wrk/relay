const PAGES = {
  overview: ["Overview", "Turns replies into booked calls"],
  signals: ["Signals", "Demo buying signals (hard-coded fixture)"],
  finder: ["Lead finder", "From an ICP to a queue, with the reason at each step"],
  inbox: ["Inbox", "A person approves every send"],
  calls: ["Calls", "Slots held after an interested reply"],
  analytics: ["Analytics", "Intent, speed, and cost by campaign"],
  team: ["Team", "Roles, approval policy, and the workspace key"],
  why: ["Why Grok", "What this product uses that a generic model does not"],
  settings: ["Settings", "ICP, autoresponder rules, and the suppression list"],
};

const LABELS = {
  interested: "Interested",
  question: "Question",
  objection: "Objection",
  not_now: "Not now",
  unsubscribe: "Unsubscribe",
  out_of_office: "Out of office",
  wrong_person: "Wrong person",
  no_reply: "No reply",
};

const boot = document.getElementById("boot");
const view = document.getElementById("view");
const errorEl = document.getElementById("error");
let state = null;

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]
  ));
}

function page() {
  const hash = location.hash.replace("#", "");
  return PAGES[hash] ? hash : "overview";
}

function showError(message) {
  errorEl.hidden = !message;
  errorEl.textContent = message || "";
}

const actorSelect = document.getElementById("actor");
let actorId = "";

function actorHeaders() {
  return actorId ? { "x-relay-actor": actorId } : {};
}

function renderActorPicker() {
  if (!actorSelect) return;
  const members = state.enterprise?.org?.members || [];
  if (!members.some((member) => member.id === actorId)) {
    // Start as the first member who can approve, so the demo inbox works out of the box.
    actorId = (members.find((member) => member.role !== "viewer") || members[0])?.id ?? "";
  }
  actorSelect.innerHTML = members
    .map((member) => `<option value="${esc(member.id)}"${member.id === actorId ? " selected" : ""}>${esc(member.name)} (${esc(member.role)})</option>`)
    .join("");
}

actorSelect?.addEventListener("change", () => {
  actorId = actorSelect.value;
});

function render() {
  const current = page();
  renderActorPicker();
  document.getElementById("kicker").textContent = PAGES[current][0];
  document.getElementById("title").textContent = PAGES[current][1];
  document.getElementById("mode").textContent = state.mode === "live" ? "Live" : "Demo";
  document.getElementById("model").textContent = state.model === "grok-4.7" ? "grok-4.7 (placeholder)" : state.model;
  document.getElementById("notice").textContent = state.readOnly ? `${state.notice} Writes are off.` : state.notice;
  document.getElementById("nav-mode").textContent = `${state.autoresponder.settings.mode} mode · ${state.autoresponder.mailbox}`;
  document.getElementById("run").textContent = state.mode === "live" ? "Run live" : "Run demo";
  document.getElementById("theme").textContent = document.documentElement.dataset.theme === "light" ? "Dark" : "Light";
  for (const button of document.querySelectorAll("#nav button")) {
    button.setAttribute("aria-current", button.dataset.page === current ? "true" : "false");
  }
  const screens = {
    overview: renderOverview,
    signals: renderSignals,
    finder: renderFinder,
    inbox: renderInbox,
    calls: renderCalls,
    analytics: renderAnalytics,
    team: renderTeam,
    why: renderWhy,
    settings: renderSettings,
  };
  view.innerHTML = screens[current]();
}

function metric(value, label) {
  return `<article class="metric"><b>${esc(value)}</b><span>${esc(label)}</span></article>`;
}

function renderOverview() {
  const m = state.metrics;
  const steps = [
    [state.finder.sourced, "Sourced"],
    [state.finder.companies, "Companies"],
    [state.finder.qualified.length, "Qualified"],
    [m.contacted, "Contacted"],
    [m.replies, "Replies"],
    [m.callsBooked, "Calls"],
  ];
  const campaigns = (state.campaigns || [])
    .map((campaign) => `<article class="row"><header><strong>${esc(campaign.name)}</strong><span class="tag kept">${esc(campaign.leads)}</span></header><p class="small">${esc(campaign.icp)}</p></article>`)
    .join("");
  const leads = state.finder.qualified
    .map((lead) => `<article class="row"><header><strong>${esc(lead.name)}</strong><span class="tag queued">${esc(lead.score)}</span></header><p class="small muted">${esc(lead.title)}, ${esc(lead.company)}</p><p class="small">${esc(lead.whyFit)}</p></article>`)
    .join("");
  const waiting = state.autoresponder.items.filter((item) => item.status === "needs_approval" || item.status === "escalated");
  const queue = waiting
    .map((item) => `<article class="row"><header><strong>${esc(item.name)}</strong><span class="tag ${esc(item.status)}">${esc(item.status.replace("_", " "))}</span></header><p class="small muted">${esc(LABELS[item.category] || item.category)} · ${esc(item.company)}</p><p class="small">${esc(item.detail)}</p></article>`)
    .join("");
  return `
    <section class="metrics">
      ${metric(m.leadsFound, "Leads found")}
      ${metric(m.contacted, "Contacted")}
      ${metric(m.replies, "Replies")}
      ${metric(`${m.positiveRate}%`, "Positive rate")}
      ${metric(m.positiveReplies, "Positive replies")}
      ${metric(m.callsBooked, "Calls booked")}
    </section>
    <section class="funnel">${steps.map(([n, label]) => `<div><strong>${esc(n)}</strong><span>${esc(label)}</span></div>`).join("")}</section>
    <section class="card" style="margin-bottom:12px"><h2>Campaigns</h2><div class="list">${campaigns}</div></section>
    <section class="split">
      <div class="card"><h2>Qualified this pass</h2><div class="list">${leads || "<p class='muted'>No qualified leads.</p>"}</div></div>
      <div class="card"><h2>Needs a person</h2><div class="list">${queue || "<p class='muted'>The queue is clear.</p>"}</div></div>
    </section>`;
}

function renderSignals() {
  const cards = (state.enterprise?.signals || [])
    .map((signal) => `<article class="row"><header><strong>${esc(signal.company)}</strong><span class="tag ${signal.triggersOutreach ? "queued" : "dropped"}">${signal.triggersOutreach ? "Queued" : "Watch"}</span></header><p class="small muted">${esc(signal.tool)} · ${esc(signal.kind)} · ${esc(signal.grokCallId)}</p><p class="small">${esc(signal.citation)}</p><p class="small">${esc(signal.whyNow)}</p></article>`)
    .join("");
  return `<section class="card" style="margin-bottom:12px"><p class="kicker">Demo / not wired yet</p><p>These cards are a hard-coded fictional set, even in live mode. The live lead finder is what asks Grok for x_search and web_search. This page shows what a citation next to a decision looks like.</p></section><div class="list">${cards}</div>`;
}

function renderAnalytics() {
  const report = state.enterprise?.analytics;
  if (!report) return `<p class="muted">No analytics yet.</p>`;
  const intents = Object.entries(report.repliesByIntent)
    .map(([name, count]) => `<article class="metric"><b>${esc(count)}</b><span>${esc(name.replaceAll("_", " "))}</span></article>`)
    .join("");
  const reps = report.byRep
    .map((rep) => `<tr><td>${esc(rep.name)}</td><td>${esc(rep.role)}</td><td>${esc(rep.replies)}</td><td>${esc(rep.booked)}</td></tr>`)
    .join("");
  const camps = report.byCampaign
    .map((row) => `<tr><td>${esc(row.name)}</td><td>${esc(row.leads)}</td><td>${esc(row.replies)}</td><td>${esc(row.booked)}</td></tr>`)
    .join("");
  const tokens = report.tokens.map((row) => `<li>${esc(row.stage)}: ${row.tokens == null ? "n/a" : esc(row.tokens)}. ${esc(row.note)}</li>`).join("");
  return `<section class="metrics">${metric(`${report.bookedCallRate}%`, "Booked call rate")}${metric(`${report.medianHoursToFirstResponse}h`, "Median first response")}</section><section class="metrics">${intents}</section><section class="settings"><article class="card"><h2>By rep</h2><table><thead><tr><th>Name</th><th>Role</th><th>Replies</th><th>Booked</th></tr></thead><tbody>${reps}</tbody></table></article><article class="card"><h2>By campaign</h2><table><thead><tr><th>Campaign</th><th>Leads</th><th>Replies</th><th>Booked</th></tr></thead><tbody>${camps}</tbody></table></article></section><article class="card" style="margin-top:12px"><h2>Tokens</h2><ul class="reasoning">${tokens}</ul></article>`;
}

function renderTeam() {
  const org = state.enterprise?.org;
  if (!org) return `<p class="muted">No workspace.</p>`;
  const rows = org.members
    .map((member) => `<tr><td>${esc(member.name)}</td><td>${esc(member.email)}</td><td>${esc(member.role)}</td></tr>`)
    .join("");
  return `<section class="settings"><article class="card"><h2>${esc(org.name)}</h2><p class="small">Approval ${esc(org.approval)}. Retention ${esc(org.retentionDays)} days and daily send limit ${esc(org.dailySendLimit)} are shown here (demo / not wired yet; nothing enforces them).</p><table><thead><tr><th>Name</th><th>Email</th><th>Role</th></tr></thead><tbody>${rows}</tbody></table><p class="small muted">Viewer can read and export. Rep can approve. Admin and owner can change policy. The Acting-as picker in the nav sends x-relay-actor. OIDC and SAML helpers exist but are not wired yet. HubSpot and Salesforce clients stay off without a token and nothing calls them. See docs/security.md.</p></article><article class="card"><h2>Workspace API key</h2><p class="small">Prefix <strong>${esc(org.apiKeyPrefix)}</strong></p><p class="small muted">This placeholder works only on a demo instance. It is not a credential. Set RELAY_API_KEY for a real workspace.</p></article></section>`;
}

function renderWhy() {
  return `<section class="card"><h2>A generic chat model cannot see today's sponsor post</h2><p>Relay's finder starts from evidence Grok fetches, not from a paragraph in the prompt. The Signals page shows this with demo cards.</p><table><thead><tr><th>Need</th><th>Grok feature</th></tr></thead><tbody>
    <tr><td>A sponsor mention from this morning</td><td>x_search, server side</td></tr>
    <tr><td>A launch page that changed this week</td><td>web_search, server side</td></tr>
    <tr><td>The full reply thread plus the brief</td><td>The configured Grok model (default id is a placeholder, see XAI_MODEL)</td></tr>
    <tr><td>A label and a held slot, not prose</td><td>strict tool calls and json_schema</td></tr>
    <tr><td>A spoken call prep</td><td>POST /v1/tts when XAI_VOICE=1</td></tr>
  </tbody></table><p class="small muted">Demo mode replays those tool names against fictional posts. Live mode is the same code with XAI_API_KEY. Token totals stay empty until a live usage field comes back. See docs/feedback-for-xai.md.</p></section>`;
}

function renderFinder() {
  const stages = state.finder.stages
    .map((stage) => {
      const items = stage.items
        .slice(0, 8)
        .map((item) => `<article class="row"><header><strong>${esc(item.title)}</strong><span class="tag ${esc(item.status)}">${item.score != null ? esc(item.score) : esc(item.status)}</span></header><p class="small muted">${esc(item.subtitle)}</p><p class="small">${esc(item.reason)}</p></article>`)
        .join("");
      const more = stage.items.length > 8 ? `<p class="small muted">${stage.items.length - 8} more in this stage.</p>` : "";
      const tools = stage.tools.length
        ? `<p class="tools">Grok called ${esc(stage.tools.map((tool) => tool.name).join(", then "))}</p>`
        : "";
      const reasoning = stage.reasoning.slice(0, 6).map((line) => `<li>${esc(line)}</li>`).join("");
      return `<section class="stage"><p class="kicker">${esc(stage.title)}</p><h2>${esc(stage.summary)}</h2><ul class="reasoning">${reasoning}</ul>${tools}<div class="list" style="margin-top:10px">${items}</div>${more}</section>`;
    })
    .join("");
  return `<section class="card" style="margin-bottom:12px"><p class="kicker">Ideal customer profile</p><p class="icp">${esc(state.finder.icp)}</p><p class="small muted">Score floor ${esc(state.finder.scoreFloor)}. Sources: web search, X search, funding news, conference exhibitors, sponsorship footprints, CSV import.</p></section><div class="stages">${stages}</div>`;
}

function renderInbox() {
  const items = state.autoresponder.items
    .map((item) => {
      const editable = !state.readOnly && (item.status === "needs_approval" || item.status === "escalated" || item.status === "approved");
      const actions = editable
        ? `<label class="small muted">Subject</label><input data-subject="${esc(item.id)}" value="${esc(item.subject)}" />
           <textarea data-body="${esc(item.id)}" rows="6">${esc(item.body)}</textarea>
           <div class="buttons">
             <button class="ghost" type="button" data-decide="edit" data-id="${esc(item.id)}">Save edit</button>
             <button class="primary" type="button" data-decide="approve" data-id="${esc(item.id)}">Approve</button>
             <button class="ghost" type="button" data-decide="send" data-id="${esc(item.id)}">Send</button>
             <button class="ghost danger" type="button" data-decide="reject" data-id="${esc(item.id)}">Reject</button>
           </div>`
        : "";
      const when = item.scheduledFor ? `<p class="small muted">Scheduled ${esc(item.scheduledFor.slice(0, 10))}</p>` : "";
      const letter = item.body && item.status !== "scheduled" ? `<p class="small"><strong>${esc(item.subject)}</strong></p><pre class="letter">${esc(item.body)}</pre>` : "";
      return `<article class="row"><header><strong>${esc(item.name)}</strong><span class="tag ${esc(item.status)}">${esc(item.status.replaceAll("_", " "))}</span></header><p class="small muted">${esc(item.title)} · ${esc(LABELS[item.category] || item.category)} · ${esc(item.company)}</p><p class="small">${esc(item.detail)}</p>${when}${letter}${actions}</article>`;
    })
    .join("");
  const audit = state.autoresponder.audit
    .slice()
    .reverse()
    .slice(0, 12)
    .map((entry) => `<li><strong>${esc(entry.actor)}</strong> <span class="muted">${esc(entry.message)}</span></li>`)
    .join("");
  return `<section class="split"><div class="list">${items}</div><aside class="card audit"><h2>Audit log</h2><ul>${audit}</ul><p class="small muted">Hourly send limit ${esc(state.autoresponder.settings.rateLimitPerHour)}, counted from real sends. Mailbox: ${esc(state.autoresponder.mailbox)}. Only SMTP sends mail, and only when configured. The hourly send limit counts real sent rows in the outbox. Gmail, Google Calendar, Cal.com, Calendly, and Smartlead push are not wired yet.</p></aside></section>`;
}

function renderCalls() {
  const calls = state.outreach.leads
    .filter((lead) => lead.booking)
    .map((lead) => `<article class="card"><p class="kicker">Held on the demo calendar</p><h2>${esc(lead.prospect.name)}</h2><p>${esc(lead.prospect.title)}, ${esc(lead.prospect.company)}</p><p class="icp">${esc(lead.booking.label)}</p><p class="small muted">30 minutes. The booking note stays in the inbox until someone approves it.</p><pre class="letter">${esc(lead.booking.body)}</pre></article>`)
    .join("");
  return calls || `<p class="muted">No calls yet.</p>`;
}

function renderSettings() {
  const rules = state.autoresponder.settings;
  const rows = Object.entries(rules.actions)
    .map(([label, action]) => `<tr><td>${esc(LABELS[label] || label)}</td><td>${esc(action)}</td></tr>`)
    .join("");
  const suppressed = state.suppression
    .map((entry) => `<tr><td>${esc(entry.domain)}</td><td>${esc(entry.reason)}</td></tr>`)
    .join("");
  const adapters = (state.connections || [])
    .map((adapter) => `<tr><td>${esc(adapter.label)}</td><td>${esc(adapter.state.replaceAll("_", " "))}</td><td>${esc(adapter.detail)}</td></tr>`)
    .join("");
  return `<section class="settings">
    <article class="card"><h2>ICP</h2><p class="icp">${esc(state.finder.icp)}</p><p class="small muted">Demo mode replays this profile. Live mode sends it to Grok with web_search and x_search.</p></article>
    <article class="card"><h2>Autoresponder</h2><p class="small">Mode <strong>${esc(rules.mode)}</strong>. Confidence floor ${esc(Math.round(rules.confidenceFloor * 100))}%. Cadence ${esc(rules.cadenceDays.join(" then "))} days. Stop on reply: ${rules.stopOnReply ? "yes" : "no"}.</p><table><thead><tr><th>Reply</th><th>Rule</th></tr></thead><tbody>${rows}</tbody></table><p class="small muted">Auto mode is opt-in. Unsubscribe and wrong person stay suppressed even if auto is on.</p></article>
    <article class="card"><h2>Suppression</h2><table><thead><tr><th>Domain</th><th>Why</th></tr></thead><tbody>${suppressed}</tbody></table></article>
    <article class="card"><h2>Connected adapters</h2><table><tbody>${adapters}</tbody></table><p class="small"><a href="/api/export/leads.csv">Export qualified leads (CSV)</a></p><p class="small muted">Ready means the env vars are set and the code uses them. Replay means demo mode is using recorded Grok turns. Off means the adapter is not configured. Not wired yet means code exists but nothing calls it. Catch-all addresses are kept out of active sends.</p></article>
    <article class="card"><h2>About</h2><p class="small muted">Relay is built by Jan Woszczak with AI coding agents, including Grok Bot.</p></article>
  </section>`;
}

document.getElementById("nav").addEventListener("click", (event) => {
  const button = event.target.closest("button[data-page]");
  if (!button) return;
  location.hash = button.dataset.page;
});

document.getElementById("theme").addEventListener("click", () => {
  const next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem("relay-theme", next); } catch (error) { /* ignore */ }
  if (state) render();
});

document.getElementById("run").addEventListener("click", async () => {
  const button = document.getElementById("run");
  button.disabled = true;
  showError("");
  try {
    const response = await fetch("/api/run", { method: "POST" });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || "Run failed.");
    state = body;
    render();
  } catch (error) {
    showError(error.message);
  } finally {
    button.disabled = false;
  }
});

view.addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-decide]");
  if (!button) return;
  button.disabled = true;
  showError("");
  try {
    const id = button.dataset.id;
    let response;
    if (button.dataset.decide === "edit") {
      const subject = document.querySelector(`[data-subject="${CSS.escape(id)}"]`)?.value ?? "";
      const body = document.querySelector(`[data-body="${CSS.escape(id)}"]`)?.value ?? "";
      response = await fetch(`/api/queue/${encodeURIComponent(id)}/edit`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...actorHeaders() },
        body: JSON.stringify({ subject, body }),
      });
    } else {
      response = await fetch(`/api/queue/${encodeURIComponent(id)}/${button.dataset.decide}`, {
        method: "POST",
        headers: actorHeaders(),
      });
    }
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || "Could not update the queue.");
    state = body;
    render();
  } catch (error) {
    showError(error.message);
    button.disabled = false;
  }
});

window.addEventListener("hashchange", () => { if (state) render(); });

function showLogin() {
  view.innerHTML = `<section class="card" style="max-width:420px"><h2>Sign in</h2><p class="small muted">This workspace is password protected. Nothing is loaded until you sign in.</p><form id="login-form"><label class="small muted" for="login-password">Password</label><input id="login-password" type="password" autocomplete="current-password" required /><div class="buttons"><button class="primary" type="submit">Sign in</button></div></form></section>`;
  document.getElementById("login-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    showError("");
    try {
      const password = document.getElementById("login-password").value;
      const login = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const loginBody = await login.json();
      if (!login.ok) throw new Error(loginBody.error || "Could not sign in.");
      const response = await fetch("/api/state");
      const body = await response.json();
      if (!response.ok || body.error) throw new Error(body.error || "Could not load the workspace.");
      state = body;
      render();
    } catch (error) {
      showError(error.message);
    }
  });
}

try {
  const payload = JSON.parse(boot.textContent);
  if (payload.login && !payload.state) showLogin();
  if (payload.error && !payload.state) showError(payload.error);
  if (payload.state) {
    state = payload.state;
    render();
  } else if (!payload.error && !payload.login) {
    showError("Open this app from the server. Run npm start.");
  }
} catch {
  showError("Open this app from the server. Run npm start.");
}
