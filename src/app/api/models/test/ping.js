import { getApiKeys } from "@/lib/localDb";
import { resolveProviderId } from "@/shared/constants/providers.js";
import { getModelMeta } from "open-sse/config/providerModels.js";
import { unwrapClineEnvelope } from "open-sse/shared/clineEnvelope.js";
import { UPDATER_CONFIG } from "@/shared/constants/config";
import { getConsistentMachineId } from "@/shared/utils/machineId";
import { isApiKeyExpired } from "@/shared/utils/keyLimit.js";
import { splitProviderAccountTag } from "@/shared/utils/accountIsolation.js";

const CLI_TOKEN_SALT = "9r-cli-auth";
const REASONING_PROBE_OFF_VALUES = new Set(["off", "none", "false", "disable", "disabled", "0"]);

function inspectParsedReasoning(parsed) {
  const firstChoice = parsed?.choices?.[0] || {};
  const msg = firstChoice.message || {};
  const rawContent = typeof msg.content === "string"
    ? msg.content
    : (Array.isArray(msg.content) ? msg.content.map((b) => (typeof b?.text === "string" ? b.text : "")).join("") : "");
  const hasThinkTag = /<think>/i.test(rawContent);
  const hasReasoningDetails = Array.isArray(msg.reasoning_details) && msg.reasoning_details.some((d) => {
    if (typeof d === "string") return d.trim().length > 0;
    if (d && typeof d === "object") {
      return Boolean((typeof d.text === "string" && d.text.trim()) || (typeof d.content === "string" && d.content.trim()));
    }
    return false;
  });
  const hasReasoningField = Boolean(
    (typeof msg.reasoning_content === "string" && msg.reasoning_content.trim()) ||
    (typeof msg.reasoning === "string" && msg.reasoning.trim()) ||
    (typeof msg.thinking === "string" && msg.thinking.trim()) ||
    (typeof msg.thinking_content === "string" && msg.thinking_content.trim()) ||
    hasReasoningDetails
  );
  const reasoningTokensRaw =
    parsed?.usage?.completion_tokens_details?.reasoning_tokens ??
    parsed?.usage?.output_tokens_details?.reasoning_tokens ??
    0;
  const reasoningTokens = Number.isFinite(Number(reasoningTokensRaw)) && Number(reasoningTokensRaw) > 0
    ? Number(reasoningTokensRaw)
    : 0;
  const reasoningDetected = hasReasoningField || hasThinkTag || reasoningTokens > 0;
  return { firstChoice, reasoningDetected, reasoningTokens };
}

function classifyReasoningProbeResult({ ok, resStatus, error, parsed, testValue }) {
  const normalizedVal = testValue !== undefined && testValue !== null ? String(testValue).trim().toLowerCase() : "";
  const testedOff = REASONING_PROBE_OFF_VALUES.has(normalizedVal);

  if (!ok) {
    return {
      probeStatus: "rejected",
      reasoningDetected: false,
      reasoningTokens: 0,
      testedValue: testValue ?? null,
      note: error || `Upstream rejected request (HTTP ${resStatus || 400})`,
    };
  }

  const { reasoningDetected, reasoningTokens } = inspectParsedReasoning(parsed);
  if (testedOff) {
    return {
      probeStatus: reasoningDetected ? "ignored" : "verified",
      reasoningDetected,
      reasoningTokens,
      testedValue: testValue ?? null,
      note: reasoningDetected
        ? "Provider returned reasoning output despite Off setting (server may force reasoning)."
        : "Verified: no reasoning output or reasoning tokens returned when set to Off.",
    };
  }

  return {
    probeStatus: reasoningDetected ? "verified" : "ignored",
    reasoningDetected,
    reasoningTokens,
    testedValue: testValue ?? null,
    note: reasoningDetected
      ? (reasoningTokens > 0
        ? `Verified: reasoning active (${reasoningTokens} reasoning tokens).`
        : "Verified: reasoning output detected.")
      : "HTTP 200 OK, but no separate reasoning block or reasoning_tokens detected (provider may ignore parameter or inline thoughts in content).",
  };
}

function createSilentWavFile() {
  const sampleRate = 16000;
  const channels = 1;
  const bitsPerSample = 16;
  const durationMs = 250;
  const sampleCount = Math.max(1, Math.floor((sampleRate * durationMs) / 1000));
  const dataSize = sampleCount * channels * (bitsPerSample / 8);
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeAscii = (offset, value) => {
    for (let i = 0; i < value.length; i += 1) {
      view.setUint8(offset + i, value.charCodeAt(i));
    }
  };

  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * channels * (bitsPerSample / 8), true);
  view.setUint16(32, channels * (bitsPerSample / 8), true);
  view.setUint16(34, bitsPerSample, true);
  writeAscii(36, "data");
  view.setUint32(40, dataSize, true);

  return new Blob([buffer], { type: "audio/wav" });
}

async function getInternalHeaders() {
  let apiKey = null;
  try {
    const keys = await getApiKeys();
    // Only borrow an unrestricted active key; when all active keys are restricted,
    // omit Authorization so internal dashboard probes use x-9r-cli-token instead of
    // hitting keyAccess 403 or charging client quota.
    const activeKeys = keys.filter((k) => k.isActive !== false && !k.isExpired && !isApiKeyExpired(k.expiresAt));
    apiKey = activeKeys.find((k) => !k.access?.restricted)?.key || null;
  } catch {}

  const headers = { "Content-Type": "application/json" };
  if (apiKey) headers["Authorization"] = `Bearer ${apiKey}`;
  headers["x-9r-cli-token"] = await getConsistentMachineId(CLI_TOKEN_SALT);
  return headers;
}

export async function pingModelByKind(
  model,
  kind,
  baseUrlOrOptions = `http://127.0.0.1:${process.env.PORT || UPDATER_CONFIG.appPort}`,
  options = {}
) {
  const defaultBaseUrl = `http://127.0.0.1:${process.env.PORT || UPDATER_CONFIG.appPort}`;
  const baseUrl = typeof baseUrlOrOptions === "string" && baseUrlOrOptions ? baseUrlOrOptions : defaultBaseUrl;
  const opts = (baseUrlOrOptions && typeof baseUrlOrOptions === "object") ? baseUrlOrOptions : (options || {});
  const reasoningProbe = opts.reasoningProbe && typeof opts.reasoningProbe === "object" ? opts.reasoningProbe : null;
  const headers = await getInternalHeaders();
  const start = Date.now();

  if (kind === "embedding") {
    const res = await fetch(`${baseUrl}/api/v1/embeddings`, {
      method: "POST",
      headers,
      body: JSON.stringify({ model, input: "test" }),
      signal: AbortSignal.timeout(15000),
    });
    const latencyMs = Date.now() - start;
    const rawText = await res.text().catch(() => "");
    let parsed = null;
    try { parsed = rawText ? JSON.parse(rawText) : null; } catch {}

    if (!res.ok) {
      const detail = parsed?.error?.message || parsed?.error || rawText;
      return { ok: false, latencyMs, error: `HTTP ${res.status}${detail ? `: ${String(detail).slice(0, 240)}` : ""}`, status: res.status };
    }
    const hasEmbedding = Array.isArray(parsed?.data) && parsed.data.length > 0 && Array.isArray(parsed.data[0]?.embedding);
    if (!hasEmbedding) {
      return { ok: false, latencyMs, status: res.status, error: "Provider returned no embedding data" };
    }
    return { ok: true, latencyMs, error: null, status: res.status };
  }

  if (kind === "image") {
    const res = await fetch(`${baseUrl}/api/v1/images/generations`, {
      method: "POST",
      headers,
      body: JSON.stringify({ model, prompt: "test" }),
      signal: AbortSignal.timeout(15000),
    });
    const latencyMs = Date.now() - start;
    const rawText = await res.text().catch(() => "");
    let parsed = null;
    try { parsed = rawText ? JSON.parse(rawText) : null; } catch {}

    if (!res.ok) {
      const detail = parsed?.error?.message || parsed?.msg || parsed?.message || parsed?.error || rawText;
      return { ok: false, latencyMs, error: `HTTP ${res.status}${detail ? `: ${String(detail).slice(0, 240)}` : ""}`, status: res.status };
    }

    const hasImages = Array.isArray(parsed?.data) && parsed.data.length > 0;
    if (!hasImages) {
      return { ok: false, latencyMs, status: res.status, error: "Provider returned no image data for this model" };
    }
    return { ok: true, latencyMs, error: null, status: res.status };
  }

  if (kind === "stt") {
    const form = new FormData();
    const sampleAudio = createSilentWavFile();
    form.append("file", sampleAudio, "test.wav");
    form.append("model", model);

    const res = await fetch(`${baseUrl}/api/v1/audio/transcriptions`, {
      method: "POST",
      headers: Object.fromEntries(Object.entries(headers).filter(([key]) => key.toLowerCase() !== "content-type")),
      body: form,
      signal: AbortSignal.timeout(15000),
    });
    const latencyMs = Date.now() - start;
    const rawText = await res.text().catch(() => "");
    let parsed = null;
    try { parsed = rawText ? JSON.parse(rawText) : null; } catch {}

    if (!res.ok) {
      const detail = parsed?.error?.message || parsed?.msg || parsed?.message || parsed?.error || rawText;
      return { ok: false, latencyMs, error: `HTTP ${res.status}${detail ? `: ${String(detail).slice(0, 240)}` : ""}`, status: res.status };
    }

    const text = typeof parsed?.text === "string" ? parsed.text : "";
    if (!text.trim()) {
      return { ok: false, latencyMs, status: res.status, error: "Provider returned no transcription text for this model" };
    }
    return { ok: true, latencyMs, error: null, status: res.status };
  }

  if (kind === "systemone") {
    const slashIdx = typeof model === "string" ? model.indexOf("/") : -1;
    const rawProvider = slashIdx > 0 ? splitProviderAccountTag(model.slice(0, slashIdx)).providerAlias : "";
    const rawModelId = slashIdx > 0 ? model.slice(slashIdx + 1) : model;
    const resolvedProvider = rawProvider ? (resolveProviderId(rawProvider) || rawProvider) : "";
    const meta = resolvedProvider ? (getModelMeta(resolvedProvider, rawModelId) || getModelMeta(rawProvider, rawModelId)) : null;
    const isFieldsShape = meta?.payloadShape === "fields";

    const res = await fetch(`${baseUrl}/api/v1/systemone`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model,
        state: "Customer: I was charged twice for my order this morning.",
        ...(isFieldsShape
          ? {
              fields: {
                probe: { type: "text", instructions: "Extract the billing issue reported by the customer." },
              },
            }
          : {
              questions: {
                probe: { type: "noul", instructions: "Is the customer reporting a billing problem?" },
              },
            }),
      }),
      signal: AbortSignal.timeout(15000),
    });
    const latencyMs = Date.now() - start;
    const rawText = await res.text().catch(() => "");
    let parsed = null;
    try { parsed = rawText ? JSON.parse(rawText) : null; } catch {}

    if (!res.ok) {
      const detail = parsed?.error?.message || parsed?.msg || parsed?.message || parsed?.error || rawText;
      return { ok: false, latencyMs, error: `HTTP ${res.status}${detail ? `: ${String(detail).slice(0, 240)}` : ""}`, status: res.status };
    }

    const answerMap = isFieldsShape
      ? (parsed?.fields || parsed?.values || parsed?.answers || parsed?.result)
      : parsed?.answers;
    const hasAnswers = answerMap && typeof answerMap === "object" && Object.keys(answerMap).length > 0;
    if (!hasAnswers) {
      return {
        ok: false,
        latencyMs,
        status: res.status,
        error: isFieldsShape
          ? "Provider returned no extracted fields for this model"
          : "Provider returned no answers for this model",
      };
    }
    return { ok: true, latencyMs, error: null, status: res.status };
  }

  const probeRule = reasoningProbe
    ? (reasoningProbe.modelReasoningRule || reasoningProbe.rule || { schema: "auto" })
    : null;
  const probeTestValue = reasoningProbe
    ? (reasoningProbe.testValue !== undefined ? reasoningProbe.testValue : probeRule?.defaultValue)
    : undefined;
  const requestHeaders = reasoningProbe
    ? {
        ...headers,
        "x-9r-reasoning-probe": JSON.stringify({
          modelReasoningRule: probeRule,
          testValue: probeTestValue,
        }),
      }
    : headers;

  const res = await fetch(`${baseUrl}/api/v1/chat/completions`, {
    method: "POST",
    headers: requestHeaders,
    body: JSON.stringify({
      model,
      // 1024 tokens: reasoning models (ClinePass/kimi-k3, deepseek-v4-pro, etc.) spend
      // their budget on chain-of-thought before emitting an answer. A tiny probe like
      // max_tokens:16 starves the answer and yields a false "no choices" failure.
      // See issue #3010.
      max_tokens: 1024,
      stream: false,
      messages: [
        {
          role: "user",
          content: reasoningProbe
            ? "Solve 17 * 23 and answer with the number."
            : "hi",
        },
      ],
    }),
    signal: AbortSignal.timeout(15000),
  });
  const latencyMs = Date.now() - start;

  const rawText = await res.text().catch(() => "");
  let parsed = null;
  try { parsed = rawText ? JSON.parse(rawText) : null; } catch {}

  // Unwrap before the choices checks below. No-op for providers that do not
  // opt in via transport.quirks.clineEnvelope.
  const rawPrefix = typeof model === "string" ? model.split("/")[0] : "";
  const providerId = resolveProviderId(splitProviderAccountTag(rawPrefix).providerAlias);
  parsed = unwrapClineEnvelope(parsed, providerId);

  const buildProbeExtra = (ok, errText) => (
    reasoningProbe
      ? classifyReasoningProbeResult({
          ok,
          resStatus: res.status,
          error: errText,
          parsed,
          testValue: probeTestValue,
        })
      : {}
  );

  if (!res.ok) {
    const detail = parsed?.error?.message || parsed?.msg || parsed?.message || parsed?.error || rawText;
    const error = `HTTP ${res.status}${detail ? `: ${String(detail).slice(0, 500)}` : ""}`;
    return {
      ok: false,
      latencyMs,
      error,
      status: res.status,
      ...buildProbeExtra(false, error),
    };
  }

  const providerStatus = parsed?.status;
  const providerMsg = parsed?.msg || parsed?.message;
  const hasProviderErrorStatus = providerStatus !== undefined
    && providerStatus !== null
    && String(providerStatus) !== "200"
    && String(providerStatus) !== "0";
  if (hasProviderErrorStatus && providerMsg) {
    const error = `Provider status ${providerStatus}: ${String(providerMsg).slice(0, 240)}`;
    return {
      ok: false,
      latencyMs,
      status: res.status,
      error,
      ...buildProbeExtra(false, error),
    };
  }

  if (parsed?.error) {
    const providerError = parsed?.error?.message || parsed?.error || "Provider returned an error";
    const error = String(providerError).slice(0, 240);
    return {
      ok: false,
      latencyMs,
      status: res.status,
      error,
      ...buildProbeExtra(false, error),
    };
  }

  const hasChoices = Array.isArray(parsed?.choices) && parsed.choices.length > 0;

  // Soft-pass (issue #3010): a reasoning model may burn its whole budget on
  // chain-of-thought and return finish_reason:"length" with empty content but
  // non-empty reasoning/thinking. That's a successful connection, not a failure.
  const firstChoice = parsed?.choices?.[0] || {};
  const hasReasoning =
    firstChoice.message?.reasoning ||
    firstChoice.message?.reasoning_content ||
    firstChoice.message?.thinking ||
    firstChoice.message?.thinking_content;
  const contentEmpty = !String(firstChoice.message?.content || "").trim();
  if (hasChoices && firstChoice.finish_reason === "length" && contentEmpty && hasReasoning) {
    return {
      ok: true,
      latencyMs,
      error: null,
      status: res.status,
      note: "reasoning-only response (length-limited)",
      ...buildProbeExtra(true, null),
    };
  }

  if (!hasChoices) {
    const error = "Provider returned no completion choices for this model";
    return {
      ok: false,
      latencyMs,
      status: res.status,
      error,
      ...buildProbeExtra(false, error),
    };
  }

  return {
    ok: true,
    latencyMs,
    error: null,
    status: res.status,
    ...buildProbeExtra(true, null),
  };
}
