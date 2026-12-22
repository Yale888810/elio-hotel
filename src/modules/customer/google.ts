import { randomBytes } from "node:crypto";
import { CodeChallengeMethod, OAuth2Client, type TokenPayload } from "google-auth-library";
import { z } from "zod";
import { localPreview, publicUrl } from "@/lib/env";
import { equalsSecret, privateCookie } from "@/lib/security";
import { seal, unseal } from "@/lib/sealed";
import { Problem } from "@/lib/problem";
import type { Locale } from "@/lib/locale";

export const flowCookie = "elio_google_flow";
const flowSeconds = 600;
const flowPath = "/api/auth/google";
const stateInput = z.object({
  state: z.string().length(43), nonce: z.string().length(43), verifier: z.string().min(43).max(128),
  locale: z.enum(["vi", "en"]), bookingId: z.uuid().optional(), expiresAt: z.number(),
});
type State = z.infer<typeof stateInput>;

export function googleEnabled() {
  return Boolean(process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim()
    && (localPreview() || publicUrl().protocol === "https:"));
}

function client() {
  if (!googleEnabled()) throw new Problem("NOT_FOUND", 404);
  return new OAuth2Client({
    clientId: process.env.GOOGLE_CLIENT_ID?.trim(), clientSecret: process.env.GOOGLE_CLIENT_SECRET?.trim(),
    redirectUri: new URL(flowPath + "/callback", publicUrl()).toString(),
  });
}

export function flowOptions(age = flowSeconds) {
  return { ...privateCookie(age), path: flowPath };
}

export async function beginGoogle(locale: Locale, bookingId?: string) {
  const google = client();
  const pkce = await google.generateCodeVerifierAsync();
  const state: State = {
    state: randomBytes(32).toString("base64url"), nonce: randomBytes(32).toString("base64url"),
    verifier: pkce.codeVerifier, locale, bookingId, expiresAt: Date.now() + flowSeconds * 1000,
  };
  const authorization = new URL(google.generateAuthUrl({
    scope: ["openid", "email", "profile"], state: state.state,
    code_challenge: pkce.codeChallenge, code_challenge_method: CodeChallengeMethod.S256,
  }));
  authorization.searchParams.set("nonce", state.nonce);
  return { authorization, cookie: seal(flowCookie, JSON.stringify(state)) };
}

export function readGoogleFlow(cookie: string | undefined, state: string | null): State | null {
  if (!cookie || !state || state.length !== 43) return null;
  try {
    const value = stateInput.parse(JSON.parse(unseal(flowCookie, cookie)));
    return value.expiresAt > Date.now() && equalsSecret(state, value.state) ? value : null;
  } catch {
    return null;
  }
}

export function googleIdentity(payload: TokenPayload | undefined, nonce: string) {
  const verified = z.object({ sub: z.string().min(1).max(255), email: z.email().max(254), email_verified: z.literal(true),
    nonce: z.string().length(43), name: z.string().max(300).optional() }).safeParse(payload);
  if (!verified.success || !equalsSecret(verified.data.nonce, nonce)) throw new Problem("SIGN_IN_FAILED", 401);
  const { sub, email, name } = verified.data;
  return { sub, email: email.toLowerCase(), name: name?.trim().slice(0, 100) || email.split("@")[0].slice(0, 100) };
}

export async function completeGoogle(code: string, state: State) {
  const google = client();
  const { tokens } = await google.getToken({ code, codeVerifier: state.verifier });
  if (!tokens.id_token) throw new Problem("SIGN_IN_FAILED", 401);
  const ticket = await google.verifyIdToken({ idToken: tokens.id_token, audience: process.env.GOOGLE_CLIENT_ID?.trim() });
  return googleIdentity(ticket.getPayload(), state.nonce);
}
