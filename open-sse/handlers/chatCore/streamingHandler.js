import crypto from "node:crypto";
import { FORMATS } from "../../translator/formats.js";
import { needsTranslation } from "../../translator/index.js";
import { createSSETransformStreamWithLogger, createPassthroughStreamWithLogger } from "../../utils/stream.js";
import { pipeWithDisconnect } from "../../utils/streamHandler.js";
import { PROVIDERS } from "../../config/providers.js";
import { HTTP_STATUS, STREAM_STALL_TIMEOUT_MS } from "../../config/runtimeConfig.js";
import { buildAbortedResponsesTerminalBytes } from "../../utils/responsesStreamHelpers.js";
import { buildStreamErrorBytes } from "../../utils/streamHelpers.js";
import { buildRequestDetail, extractRequestConfig, saveUsageStats, formatDoneLine } from "./requestDetail.js";
import { saveRequestDetail } from "@/lib/usageDb.js";
import { SSE_HEADERS_CORS as SSE_HEADERS } from "../../utils/sseConstants.js";
import { upstreamResponseHeaders } from "../../utils/upstreamHeaders.js";
import { unwrapClineEnvelope } from "../../shared/clineEnvelope.js";
import { translateNonStreamingResponse } from "./nonStreamingHandler.js";

function jsonCompletionToOpenAISSE(json, fallbackModel) {
  const id = json?.id || `chatcmpl-${Date.now()}`;
  const created = json?.created || Math.floor(Date.now() / 1000);
  const model = json?.model || fallbackModel || "model";
  const choices = Array.isArray(json?.choices) ? json.choices : [];
  const frames = [];

  for (const choice of choices) {
    const index = choice?.index ?? 0;
    const msg = choice?.message || {};
    const finishReason = choice?.finish_reason || "stop";

    const initialDelta = { role: msg.role || "assistant" };
    if (typeof msg.reasoning_content === "string" && msg.reasoning_content.length > 0) {
      initialDelta.reasoning_content = msg.reasoning_content;
    } else if (typeof msg.reasoning === "string" && msg.reasoning.length > 0) {
      initialDelta.reasoning_content = msg.reasoning;
    }
    if (typeof msg.content === "string" && msg.content.length > 0) {
      initialDelta.content = msg.content;
    }
    if (Array.isArray(msg.tool_calls) && msg.tool_calls.length > 0) {
      initialDelta.tool_calls = msg.tool_calls.map((tc, tcIdx) => ({
        index: tcIdx,
        ...tc,
      }));
    }

    frames.push(`data: ${JSON.stringify({
      id,
      object: "chat.completion.chunk",
      created,
      model,
      choices: [{ index, delta: initialDelta, finish_reason: null }],
    })}\n\n`);

    const finishChunk = {
      id,
      object: "chat.completion.chunk",
      created,
      model,
      choices: [{ index, delta: {}, finish_reason: finishReason }],
    };
    if (json?.usage) finishChunk.usage = json.usage;
    frames.push(`data: ${JSON.stringify(finishChunk)}\n\n`);
  }

  if (choices.length === 0 && json?.usage) {
    frames.push(`data: ${JSON.stringify({
      id,
      object: "chat.completion.chunk",
      created,
      model,
      choices: [],
      usage: json.usage,
    })}\n\n`);
  }

  frames.push("data: [DONE]\n\n");
  return frames.join("");
}

// Codex returns Responses API SSE → which client format to translate INTO, by request sourceFormat.
// Gemini-family all map to ANTIGRAVITY decoder; unknown sources fall back to OPENAI.
const CODEX_SOURCE_TO_TARGET = {
  [FORMATS.OPENAI_RESPONSES]: FORMATS.OPENAI_RESPONSES,
  [FORMATS.CLAUDE]: FORMATS.CLAUDE,
  [FORMATS.ANTIGRAVITY]: FORMATS.ANTIGRAVITY,
  [FORMATS.GEMINI]: FORMATS.ANTIGRAVITY,
  [FORMATS.GEMINI_CLI]: FORMATS.ANTIGRAVITY,
};

/**
 * Determine which SSE transform stream to use based on provider/format.
 */
function buildTransformStream({ provider, sourceFormat, targetFormat, userAgent, reqLogger, toolNameMap, customToolNames, model, connectionId, body, onStreamComplete, apiKey, credentials }) {
  const isDroidCLI = userAgent?.toLowerCase().includes("droid") || userAgent?.toLowerCase().includes("codex-cli");
  // Responses-API providers (e.g. codex) emit Responses SSE → translate into client format
  const isResponsesProvider = PROVIDERS[provider]?.format === FORMATS.OPENAI_RESPONSES;
  const needsCodexTranslation = isResponsesProvider && targetFormat === FORMATS.OPENAI_RESPONSES && !isDroidCLI;

  if (needsCodexTranslation) {
    const codexTarget = CODEX_SOURCE_TO_TARGET[sourceFormat] || FORMATS.OPENAI;
    return createSSETransformStreamWithLogger(FORMATS.OPENAI_RESPONSES, codexTarget, provider, reqLogger, toolNameMap, model, connectionId, body, onStreamComplete, apiKey, customToolNames, credentials);
  }

  if (needsTranslation(targetFormat, sourceFormat)) {
    return createSSETransformStreamWithLogger(targetFormat, sourceFormat, provider, reqLogger, toolNameMap, model, connectionId, body, onStreamComplete, apiKey, customToolNames, credentials);
  }

  // The passthrough path has no format translation, so the fingerprint's tool
  // rename map (read -> read_client) has to be handed over explicitly —
  // otherwise the client receives a call to a tool it never declared (#4986).
  return createPassthroughStreamWithLogger(provider, reqLogger, model, connectionId, body, onStreamComplete, apiKey, toolNameMap);
}

function stripHtmlTags(text) {
  let out = "";
  let inTag = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "<") {
      inTag = true;
      continue;
    }
    if (ch === ">") {
      inTag = false;
      out += " ";
      continue;
    }
    if (!inTag) out += ch;
  }
  return out.replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * Handle streaming response — pipe provider SSE through transform stream to client.
 */
export async function handleStreamingResponse({ providerResponse, provider, model, sourceFormat, targetFormat, userAgent, body, stream, translatedBody, finalBody, requestStartTime, connectionId, apiKey, clientRawRequest, onRequestSuccess, reqLogger, toolNameMap, customToolNames, streamController, onStreamComplete, streamDetailId, pxpipe, reqTag, log, credentials }) {
  // When upstream returns HTML/text instead of SSE (e.g. Cloudflare 5xx error
  // page), piping it through the SSE transform stream causes Next.js
  // "failed to pipe response" and crashes the chat router. Read the body,
  // pull a short human-readable message from the <title>, sanitize it, and
  // return a clean JSON error instead. The message is stripped of HTML tags
  // and clamped so untrusted upstream text never reaches the client verbatim
  // (the UI may render error.message as HTML).
  const upstreamContentType = (providerResponse.headers.get('content-type') || '').toLowerCase();
  if (upstreamContentType && !upstreamContentType.includes('text/event-stream') && !upstreamContentType.includes('application/json')) {
    const bodyText = await providerResponse.text().catch(() => '');
    const titleMatch = bodyText.match(/<title>([^<]+)<\/title>/i);
    const sanitizedTitle = stripHtmlTags(titleMatch?.[1] || '').slice(0, 160);
    const shortMsg = sanitizedTitle
      || (bodyText.length < 200 ? stripHtmlTags(bodyText).slice(0, 160) : `Upstream returned non-SSE response (${upstreamContentType})`);
    const status = providerResponse.status || 502;
    if (log?.errorLine) log.errorLine(reqTag, "✗", `BLOCKED ${status} · ${provider}/${model} · non-SSE (${upstreamContentType})\n    ${shortMsg}`);
    else console.warn(`[STREAM] ${provider} | ${model} | blocked pipe: ${shortMsg} [${status}]`);
    streamController?.handleError?.(new Error(`upstream non-SSE: ${status}`));
    return {
      success: false,
      response: new Response(JSON.stringify({ error: { message: `[${status}]: ${shortMsg}` } }), {
        status,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      }),
    };
  }

  let effectiveProviderResponse = providerResponse;
  let effectiveTargetFormat = targetFormat;
  if (upstreamContentType.includes('application/json') && !upstreamContentType.includes('text/event-stream')) {
    const rawJsonText = await providerResponse.text().catch(() => '');
    const trimmedJson = rawJsonText.trimStart();
    if (trimmedJson.startsWith('data:')) {
      effectiveProviderResponse = new Response(rawJsonText, {
        status: providerResponse.status,
        headers: providerResponse.headers,
      });
    } else {
      let parsedJson = null;
      try {
        parsedJson = rawJsonText ? JSON.parse(rawJsonText) : null;
      } catch {}
      if (!parsedJson || typeof parsedJson !== 'object') {
        const status = providerResponse.status >= 400 ? providerResponse.status : 502;
        streamController?.handleError?.(new Error(`upstream invalid JSON on stream: ${status}`));
        return {
          success: false,
          status,
          response: new Response(JSON.stringify({ error: { message: `[${status}]: Upstream returned invalid JSON on streaming request` } }), {
            status,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
          }),
        };
      }
      if (parsedJson.error) {
        const errMsg = parsedJson.error?.message || (typeof parsedJson.error === 'string' ? parsedJson.error : 'Upstream returned error');
        const status = Number(parsedJson.error?.status) >= 400
          ? Number(parsedJson.error.status)
          : (providerResponse.status >= 400 ? providerResponse.status : 502);
        streamController?.handleError?.(new Error(errMsg));
        return {
          success: false,
          status,
          response: new Response(JSON.stringify({ error: { message: errMsg } }), {
            status,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
          }),
        };
      }
      const unwrapped = unwrapClineEnvelope(parsedJson, provider);
      const openAIBody = targetFormat !== FORMATS.OPENAI
        ? translateNonStreamingResponse(unwrapped, targetFormat, FORMATS.OPENAI, customToolNames)
        : unwrapped;
      const ssePayload = jsonCompletionToOpenAISSE(openAIBody, model);
      effectiveProviderResponse = new Response(ssePayload, {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      });
      effectiveTargetFormat = FORMATS.OPENAI;
    }
  }

  if (onRequestSuccess) {
    Promise.resolve()
      .then(onRequestSuccess)
      .catch(err => {
        console.error("[ChatCore] onRequestSuccess failed:", err?.message || err);
      });
  }

  const transformStream = buildTransformStream({ provider, sourceFormat, targetFormat: effectiveTargetFormat, userAgent, reqLogger, toolNameMap, customToolNames, model, connectionId, body, onStreamComplete, apiKey, credentials });

  // Terminal bytes when the stream aborts after HTTP 200 was already sent, so the
  // client sees a real error instead of a silently truncated stream.
  // Responses passthrough keeps its own response.failed shape; every other client
  // format gets the OpenAI error frame + [DONE], or `event: error` for Claude.
  const isResponsesPassthrough = sourceFormat === FORMATS.OPENAI_RESPONSES && effectiveTargetFormat === FORMATS.OPENAI_RESPONSES;
  const onAbortTerminal = isResponsesPassthrough
    ? buildAbortedResponsesTerminalBytes
    : (message) => buildStreamErrorBytes(HTTP_STATUS.GATEWAY_TIMEOUT, message, sourceFormat);
  const stallTimeoutMs = PROVIDERS[provider]?.stallTimeoutMs || STREAM_STALL_TIMEOUT_MS;
  const transformedBody = pipeWithDisconnect(effectiveProviderResponse, transformStream, streamController, onAbortTerminal, stallTimeoutMs);

  saveRequestDetail(buildRequestDetail({
    provider, model, connectionId,
    latency: { ttft: 0, total: Date.now() - requestStartTime },
    tokens: { prompt_tokens: 0, completion_tokens: 0 },
    request: extractRequestConfig(body, stream),
    providerRequest: finalBody || translatedBody || null,
    providerResponse: "[Streaming - raw response not captured]",
    response: { content: "[Streaming in progress...]", thinking: null, type: "streaming" },
    pxpipe,
    status: "success"
  }, { id: streamDetailId })).catch(err => {
    console.error("[RequestDetail] Failed to save streaming request:", err.message);
  });

  return {
    success: true,
    response: new Response(transformedBody, { headers: { ...SSE_HEADERS, ...upstreamResponseHeaders(providerResponse.headers) } })
  };
}

/**
 * Build onStreamComplete callback for streaming usage tracking.
 */
export function buildOnStreamComplete({ provider, model, connectionId, apiKey, requestStartTime, body, stream, finalBody, translatedBody, clientRawRequest, pxpipe, reqTag, log }) {
  const streamDetailId = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;

  const onStreamComplete = (contentObj, usage, ttftAt) => {
    const latency = {
      ttft: ttftAt ? ttftAt - requestStartTime : Date.now() - requestStartTime,
      total: Date.now() - requestStartTime
    };
    const safeContent = contentObj?.content || "[Empty streaming response]";
    const safeThinking = contentObj?.thinking || null;

    saveRequestDetail(buildRequestDetail({
      provider, model, connectionId,
      latency,
      tokens: usage || { prompt_tokens: 0, completion_tokens: 0 },
      request: extractRequestConfig(body, stream),
      providerRequest: finalBody || translatedBody || null,
      providerResponse: safeContent,
      response: { content: safeContent, thinking: safeThinking, type: "streaming" },
      pxpipe,
      status: "success"
    }, { id: streamDetailId })).catch(err => {
      console.error("[RequestDetail] Failed to update streaming content:", err.message);
    });

    // Persist stream usage to DB (no console line; the "📊 done" line below is authoritative)
    saveUsageStats({ provider, model, tokens: usage, connectionId, apiKey, endpoint: clientRawRequest?.endpoint, label: "STREAM USAGE", silent: true });
    if (log?.line) log.line(reqTag, "📊", formatDoneLine({ usage, latency }));
  };

  return { onStreamComplete, streamDetailId };
}
