import type { ApiErrorBody } from "./types";

export class ApiError extends Error {
  status: number;
  code: string;
  details: { field: string; message: string }[];

  constructor(
    message: string,
    status: number,
    code = "error",
    details: { field: string; message: string }[] = [],
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }

  get fieldErrors() {
    return Object.fromEntries(this.details.map((d) => [d.field, d.message]));
  }
}

type RequestOptions = Omit<RequestInit, "body"> & {
  body?: unknown;
  rawBody?: BodyInit;
  retries?: number;
};

const RETRYABLE_STATUSES = [408, 502, 503, 504];

async function fetchWithRetry(
  path: string,
  init: RequestInit,
  retries: number,
): Promise<Response> {
  let lastError: Error | null = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await fetch(path, init);
      if (RETRYABLE_STATUSES.includes(response.status) && attempt < retries) {
        await new Promise((r) => setTimeout(r, Math.pow(2, attempt) * 300));
        continue;
      }
      return response;
    } catch (error) {
      lastError = error as Error;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, Math.pow(2, attempt) * 300));
      }
    }
  }
  throw lastError ?? new Error("Request failed");
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  // Only reading is repeated. A change may have been made even though its answer
  // was lost, and sending it again would make a second export or invitation.
  const isRead = (options.method ?? "GET").toUpperCase() === "GET";
  const { body, rawBody, headers, retries = isRead ? 1 : 0, ...rest } = options;
  const init: RequestInit = {
    ...rest,
    credentials: "same-origin",
    headers: {
      Accept: "application/json",
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...headers,
    },
    body: rawBody ?? (body !== undefined ? JSON.stringify(body) : undefined),
  };

  const response = await fetchWithRetry(path, init, retries);
  if (response.status === 204) return undefined as T;

  const text = await response.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    const payload = parsed as ApiErrorBody | null;
    const message =
      payload?.error?.message ??
      (response.status === 401
        ? "Your session has expired. Sign in again."
        : "Something went wrong. Please try again.");
    throw new ApiError(
      message,
      response.status,
      payload?.error?.code ?? "error",
      payload?.error?.details ?? [],
    );
  }

  return parsed as T;
}

export const api = {
  get: <T>(path: string) => apiRequest<T>(path, { method: "GET" }),
  post: <T>(path: string, body?: unknown) => apiRequest<T>(path, { method: "POST", body }),
  patch: <T>(path: string, body?: unknown) => apiRequest<T>(path, { method: "PATCH", body }),
  delete: <T>(path: string) => apiRequest<T>(path, { method: "DELETE" }),
};

export function errorMessage(error: unknown, fallback = "Something went wrong.") {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}
