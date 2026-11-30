// Per-API-key token limit enforcement gate for inference endpoints.
import { getApiKeyByKey } from "@/lib/db/repos/apiKeysRepo.js";
import { extractClientApiKey } from "../utils/clientApiKey.js";
import { isApiKeyExpired, keyExpiredMessage, keyLimitExceededMessage } from "@/shared/utils/keyLimit.js";
import { errorResponse } from "open-sse/utils/error.js";
import { HTTP_STATUS } from "open-sse/config/runtimeConfig.js";
import * as log from "../utils/logger.js";

export function getClientApiKey(request) {
  return extractClientApiKey(request);
}

/**
 * Enforce per-key token limit before any credential lookup or upstream call.
 * @param {Request} request
 * @param {{ geminiFormat?: boolean }} [options]
 * @returns {Promise<Response|null>} 429 Response if exceeded, or null when allowed.
 */
export async function enforceKeyTokenLimit(request, options = {}) {
  const apiKey = extractClientApiKey(request);
  if (!apiKey) return null;

  const record = await getApiKeyByKey(apiKey);
  if (record && (record.isExpired || isApiKeyExpired(record.expiresAt))) {
    log.warn("AUTH", `key-expiry: key "${record.name || record.id}" expired (${record.expiresAt})`);
    const message = keyExpiredMessage(record.expiresAt);
    if (options.geminiFormat === true) {
      return Response.json(
        { error: { code: HTTP_STATUS.UNAUTHORIZED, message, status: "UNAUTHENTICATED" } },
        {
          status: HTTP_STATUS.UNAUTHORIZED,
          headers: { "Access-Control-Allow-Origin": "*" },
        }
      );
    }
    return errorResponse(HTTP_STATUS.UNAUTHORIZED, message);
  }

  const limit = record?.limit;
  if (!limit || limit.tokenLimit == null) return null;
  if (!limit.isExceeded) return null;

  const message = keyLimitExceededMessage(limit);
  const headers = {
    "X-RateLimit-Limit": String(limit.tokenLimit),
    "X-RateLimit-Remaining": "0",
  };

  if (limit.nextResetAt) {
    const resetMs = new Date(limit.nextResetAt).getTime();
    if (Number.isFinite(resetMs)) {
      headers["X-RateLimit-Reset"] = String(Math.floor(resetMs / 1000));
      headers["Retry-After"] = String(Math.max(1, Math.ceil((resetMs - Date.now()) / 1000)));
    }
  }

  log.warn(
    "AUTH",
    `key-limit: key "${record.name || record.id}" exceeded (${limit.tokensUsed}/${limit.tokenLimit}, ${limit.resetPeriod})`
  );

  if (options.geminiFormat === true) {
    return Response.json(
      { error: { code: HTTP_STATUS.RATE_LIMITED, message, status: "RESOURCE_EXHAUSTED" } },
      {
        status: HTTP_STATUS.RATE_LIMITED,
        headers: {
          "Access-Control-Allow-Origin": "*",
          ...headers,
        },
      }
    );
  }

  return errorResponse(HTTP_STATUS.RATE_LIMITED, message, headers);
}
