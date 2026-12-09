import type { Role } from "./model.js";

export interface OidcSettings {
  issuer: string;
  clientId: string;
  clientSecret: string;
}

export interface SamlAttributeStatement {
  email?: string;
  role?: string;
}

export function oidcSettings(env: NodeJS.ProcessEnv): OidcSettings | null {
  const issuer = env.OIDC_ISSUER?.trim() ?? "";
  const clientId = env.OIDC_CLIENT_ID?.trim() ?? "";
  const clientSecret = env.OIDC_CLIENT_SECRET?.trim() ?? "";
  if (!issuer || !clientId || !clientSecret) return null;
  return { issuer, clientId, clientSecret };
}

export function oidcAuthorizeUrl(settings: OidcSettings, redirectUri: string, state: string): string {
  const base = settings.issuer.replace(/\/$/, "");
  const params = new URLSearchParams({
    client_id: settings.clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state,
  });
  return `${base}/authorize?${params.toString()}`;
}

export function roleFromClaims(claims: { roles?: string[]; role?: string }): Role {
  const raw = (claims.roles?.[0] ?? claims.role ?? "viewer").toLowerCase();
  if (raw === "owner" || raw === "admin" || raw === "rep" || raw === "viewer") return raw;
  return "viewer";
}

export function roleFromSaml(statement: SamlAttributeStatement): Role {
  return roleFromClaims({ role: statement.role });
}
