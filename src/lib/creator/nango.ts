// Nango adapter (server only). Official platform logins run through Nango; we never see or store OAuth tokens.
// Method names checked against @nangohq/node 0.72 types: createConnectSession, get/post (proxy),
// listConnections, verifyIncomingWebhookRequest (HMAC-SHA256 in X-Nango-Hmac-Sha256, needs the webhook signing key).
import { Nango } from '@nangohq/node';
import type { CreatorPlatform } from '../api-client';
import { CREATOR_PLATFORMS } from './posts';

/** The slice of the SDK the platform readers use, so tests can pass fixture-backed fakes. */
export interface ProxyClient {
  get<T = unknown>(config: ProxyRequest): Promise<{ data: T }>;
  post<T = unknown>(config: ProxyRequest): Promise<{ data: T }>;
}
export interface ProxyRequest {
  endpoint: string;
  providerConfigKey: string;
  connectionId: string;
  params?: Record<string, string | number>;
  data?: unknown;
}

const DEFAULT_INTEGRATIONS: Record<CreatorPlatform, string> = { tiktok: 'tiktok', youtube: 'youtube', instagram: 'instagram' };

export function integrationId(platform: CreatorPlatform): string {
  return process.env[`NANGO_INTEGRATION_${platform.toUpperCase()}`]?.trim() || DEFAULT_INTEGRATIONS[platform];
}
export function platformForIntegration(key: string | undefined): CreatorPlatform | undefined {
  return key ? CREATOR_PLATFORMS.find((p) => integrationId(p) === key) : undefined;
}

export function nangoAvailable(): boolean {
  return !!process.env.NANGO_SECRET_KEY?.trim();
}

let override: Nango | null | undefined;
let cached: { key: string; hook: string; client: Nango } | null = null;

/** Null without NANGO_SECRET_KEY. */
export function getNango(): Nango | null {
  if (override !== undefined) return override;
  const key = process.env.NANGO_SECRET_KEY?.trim();
  if (!key) return null;
  const hook = process.env.NANGO_WEBHOOK_SECRET?.trim() ?? '';
  if (!cached || cached.key !== key || cached.hook !== hook) {
    const host = process.env.NANGO_HOST?.trim();
    cached = { key, hook, client: new Nango({ apiKey: key, ...(hook ? { webhookSigningKey: hook } : {}), ...(host ? { host } : {}) }) };
  }
  return cached.client;
}
/** Tests only: replace the client (null = unavailable, undefined = back to env). */
export function setNangoForTests(client: Nango | null | undefined): void {
  override = client;
}

/** True only for a body signed with NANGO_WEBHOOK_SECRET. */
export function verifyWebhook(body: string, headers: Record<string, unknown>): boolean {
  const nango = getNango();
  if (!nango || !process.env.NANGO_WEBHOOK_SECRET?.trim()) return false;
  try { return nango.verifyIncomingWebhookRequest(body, headers); } catch { return false; }
}
