export type ErrorCode =
  | "bad_request"
  | "validation_failed"
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "conflict"
  | "rate_limited"
  | "payload_too_large"
  | "unsupported_media"
  | "unavailable"
  | "timeout"
  | "policy_denied"
  | "internal";

const STATUS: Record<ErrorCode, number> = {
  bad_request: 400,
  validation_failed: 422,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  rate_limited: 429,
  payload_too_large: 413,
  unsupported_media: 415,
  unavailable: 503,
  timeout: 504,
  policy_denied: 403,
  internal: 500,
};

export class AppError extends Error {
  constructor(
    public code: ErrorCode,
    message: string,
    public opts: { retryable?: boolean; fields?: Record<string, string>; status?: number } = {},
  ) {
    super(message);
  }
  get status() {
    return this.opts.status ?? STATUS[this.code];
  }
}

export interface ErrorEnvelope {
  error: { code: ErrorCode; message: string; retryable: boolean; requestId: string; fields?: Record<string, string> };
}
