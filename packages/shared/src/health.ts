/**
 * Shape of the JSON returned by GET /api/health/live and /api/health/ready.
 * Mirrors @nestjs/terminus's HealthCheckResult so the API can return it as-is
 * (the controller's return type makes the compiler check that) and the mobile
 * app can read it without depending on any Nest package.
 */

/** Status of a single check, e.g. the "database" indicator. */
export type HealthIndicatorStatus = 'up' | 'degraded' | 'down';

export interface HealthIndicatorResult {
  status: HealthIndicatorStatus;
  /** Indicators can attach extra info, e.g. an error message when down. */
  [key: string]: unknown;
}

/** Overall status: "error" if any indicator is down. */
export type HealthStatus = 'ok' | 'degraded' | 'error' | 'shutting_down';

export interface HealthCheckResponse {
  status: HealthStatus;
  /** Indicators that are up or degraded. */
  info?: Partial<Record<string, HealthIndicatorResult>>;
  /** Indicators that are down. */
  error?: Partial<Record<string, HealthIndicatorResult>>;
  /** All indicators, whatever their status. */
  details: Record<string, HealthIndicatorResult>;
}
