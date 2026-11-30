// Pure text helpers for editing Hermes `config.yaml` / `.env` in place.
// Kept out of route.js so they are unit-testable (tests/unit/hermes-yaml.test.js).
// Implemented with linear-time line scanning (no backtracking block regexes or
// unescaped dynamic RegExp construction).
//
// Hermes YAML shapes (see https://hermes-agent.nousresearch.com/docs/user-guide/configuration):
//   model:                      # top-level mapping block (children indented)
//     provider: "custom"
//     default: "provider/model"
//   model: ""                   # fresh install ships this scalar sentinel ("not configured")
//   delegation: { ... }         # top-level, subagent model
//   auxiliary: { <task>: { provider, model, base_url, api_key } }

const STT_API_KEY_REF = "${OPENAI_API_KEY}";

function isHorizontalWhitespace(str) {
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (ch !== " " && ch !== "\t") return false;
  }
  return true;
}

function countLeadingHorizWs(str) {
  let n = 0;
  while (n < str.length && (str[n] === " " || str[n] === "\t")) {
    n++;
  }
  return n;
}

function stripLeadingNewlines(str) {
  let i = 0;
  while (i < str.length) {
    if (str[i] === "\n") {
      i += 1;
    } else if (str[i] === "\r" && str[i + 1] === "\n") {
      i += 2;
    } else {
      break;
    }
  }
  return str.slice(i);
}

// Linear-time scanner for a YAML mapping block (`key:\n  child...`).
// Matches `indentSpaces` spaces followed by `${key}:` and optional horizontal whitespace + newline,
// then consumes all lines indented >= `minChildIndent` (plus blank lines with newline).
function findBlockSpan(text, key, indentSpaces = 0, minChildIndent = 1) {
  const prefix = `${" ".repeat(indentSpaces)}${key}:`;
  let pos = 0;
  while (pos < text.length) {
    const nlIdx = text.indexOf("\n", pos);
    const lineEndWithNl = nlIdx === -1 ? text.length : nlIdx + 1;
    let line = text.slice(pos, nlIdx === -1 ? text.length : nlIdx);
    if (line.endsWith("\r")) line = line.slice(0, -1);

    if (
      nlIdx !== -1 &&
      line.startsWith(prefix) &&
      isHorizontalWhitespace(line.slice(prefix.length))
    ) {
      const start = pos;
      const bodyStart = lineEndWithNl;
      let cur = bodyStart;
      let bodyEnd = bodyStart;

      while (cur < text.length) {
        const cNl = text.indexOf("\n", cur);
        const cEndWithNl = cNl === -1 ? text.length : cNl + 1;
        let cLine = text.slice(cur, cNl === -1 ? text.length : cNl);
        if (cLine.endsWith("\r")) cLine = cLine.slice(0, -1);

        const leadingWs = countLeadingHorizWs(cLine);
        const isChild =
          (leadingWs >= minChildIndent && cLine.length > leadingWs) ||
          (isHorizontalWhitespace(cLine) && (cNl !== -1 || leadingWs >= minChildIndent));

        if (!isChild) break;
        bodyEnd = cEndWithNl;
        cur = cEndWithNl;
      }

      return {
        start,
        bodyStart,
        end: bodyEnd,
        body: text.slice(bodyStart, bodyEnd),
      };
    }

    pos = lineEndWithNl;
  }
  return null;
}

function replaceSpan(text, span, replacement) {
  return `${text.slice(0, span.start)}${replacement}${text.slice(span.end)}`;
}

// Find a single top-level `key: ...` scalar line (e.g., `model: ""`).
function findScalarLineSpan(text, key) {
  const prefix = `${key}:`;
  let pos = 0;
  while (pos < text.length) {
    const nlIdx = text.indexOf("\n", pos);
    const lineEndWithNl = nlIdx === -1 ? text.length : nlIdx + 1;
    let line = text.slice(pos, nlIdx === -1 ? text.length : nlIdx);
    if (line.endsWith("\r")) line = line.slice(0, -1);

    if (line.startsWith(prefix)) {
      return { start: pos, end: lineEndWithNl };
    }
    pos = lineEndWithNl;
  }
  return null;
}

export const buildModelBlock = (model, baseUrl) =>
  `model:\n  default: "${model}"\n  provider: "custom"\n  base_url: "${baseUrl}"\n  api_key: ${STT_API_KEY_REF}\n`;

export const buildDelegationBlock = (model, baseUrl) =>
  `delegation:\n  model: "${model}"\n  provider: "custom"\n  base_url: "${baseUrl}"\n  api_key: ${STT_API_KEY_REF}\n`;

export const buildAuxRoleBlock = (role, model, baseUrl) =>
  `  ${role}:\n    provider: "custom"\n    model: "${model}"\n    base_url: "${baseUrl}"\n    api_key: ${STT_API_KEY_REF}\n`;

const parseKeyValues = (body) => {
  const get = (key) => {
    const prefix = `${key}:`;
    let pos = 0;
    while (pos < body.length) {
      const nlIdx = body.indexOf("\n", pos);
      const nextPos = nlIdx === -1 ? body.length : nlIdx + 1;
      let line = body.slice(pos, nlIdx === -1 ? body.length : nlIdx);
      if (line.endsWith("\r")) line = line.slice(0, -1);

      const leadingWs = countLeadingHorizWs(line);
      if (leadingWs > 0) {
        const trimmedLeft = line.slice(leadingWs);
        if (trimmedLeft.startsWith(prefix)) {
          let rest = trimmedLeft.slice(prefix.length);
          rest = rest.slice(countLeadingHorizWs(rest));
          if (rest.startsWith('"') || rest.startsWith("'")) {
            rest = rest.slice(1);
          }
          const qIdx = rest.search(/["']/);
          if (qIdx !== -1) rest = rest.slice(0, qIdx);
          const cleaned = rest.trim();
          return cleaned.length > 0 ? cleaned : null;
        }
      }
      pos = nextPos;
    }
    return null;
  };
  return get;
};

// Parse current model block back to fields (best-effort, simple key:value).
// Returns null when there is no mapping block — i.e. unset or the `model: ""` sentinel.
export const parseModelBlock = (yaml) => {
  const match = findBlockSpan(yaml, "model", 0, 1);
  if (!match) return null;
  const get = parseKeyValues(match.body);
  return {
    default: get("default"),
    provider: get("provider"),
    base_url: get("base_url"),
    api_key: get("api_key"),
  };
};

export const upsertModelBlock = (yaml, newBlock) => {
  const block = findBlockSpan(yaml, "model", 0, 1);
  if (block) return replaceSpan(yaml, block, newBlock);
  // Scalar sentinel would otherwise survive the upsert and produce a duplicate `model:` key
  // (last-wins in most YAML loaders -> the 9router block is silently ignored).
  const scalar = findScalarLineSpan(yaml, "model");
  if (scalar) return replaceSpan(yaml, scalar, newBlock);
  return yaml.length > 0 ? `${newBlock}\n${yaml}` : newBlock;
};

export const upsertDelegationBlock = (yaml, newBlock) => {
  const block = findBlockSpan(yaml, "delegation", 0, 1);
  if (block) return replaceSpan(yaml, block, newBlock);
  return yaml.endsWith("\n") || yaml.length === 0 ? `${yaml}${newBlock}` : `${yaml}\n${newBlock}`;
};

export const removeDelegationBlock = (yaml) => {
  const block = findBlockSpan(yaml, "delegation", 0, 1);
  return block ? replaceSpan(yaml, block, "") : yaml;
};

export const upsertAuxRole = (yaml, role, roleBlock) => {
  const auxSpan = findBlockSpan(yaml, "auxiliary", 0, 1);
  if (!auxSpan) {
    const block = `auxiliary:\n${roleBlock}`;
    return yaml.endsWith("\n") || yaml.length === 0 ? `${yaml}${block}` : `${yaml}\n${block}`;
  }
  const roleSpan = findBlockSpan(auxSpan.body, role, 2, 4);
  const body = roleSpan ? replaceSpan(auxSpan.body, roleSpan, roleBlock) : `${auxSpan.body}${roleBlock}`;
  return replaceSpan(yaml, auxSpan, `auxiliary:\n${body}`);
};

export const removeAuxRole = (yaml, role) => {
  const auxSpan = findBlockSpan(yaml, "auxiliary", 0, 1);
  if (!auxSpan) return yaml;
  const roleSpan = findBlockSpan(auxSpan.body, role, 2, 4);
  const body = roleSpan ? replaceSpan(auxSpan.body, roleSpan, "") : auxSpan.body;
  if (body.trim() === "") return replaceSpan(yaml, auxSpan, "");
  return replaceSpan(yaml, auxSpan, `auxiliary:\n${body}`);
};

// role -> { model, provider, base_url } for every entry under "auxiliary:"
export const parseAuxRoles = (yaml) => {
  const auxSpan = findBlockSpan(yaml, "auxiliary", 0, 1);
  if (!auxSpan) return {};
  const roles = {};
  const body = auxSpan.body;
  let pos = 0;

  while (pos < body.length) {
    const nlIdx = body.indexOf("\n", pos);
    const nextPos = nlIdx === -1 ? body.length : nlIdx + 1;
    let line = body.slice(pos, nlIdx === -1 ? body.length : nlIdx);
    if (line.endsWith("\r")) line = line.slice(0, -1);

    const headerMatch = nlIdx !== -1 ? line.match(/^  ([A-Za-z0-9_]+):([ \t]*)$/) : null;
    if (headerMatch) {
      const roleName = headerMatch[1];
      const roleSpan = findBlockSpan(body.slice(pos), roleName, 2, 4);
      if (roleSpan) {
        const get = parseKeyValues(roleSpan.body);
        roles[roleName] = { model: get("model"), provider: get("provider"), base_url: get("base_url") };
        pos += roleSpan.end;
        continue;
      }
    }
    pos = nextPos;
  }

  return roles;
};

export const parseDelegationBlock = (yaml) => {
  const match = findBlockSpan(yaml, "delegation", 0, 1);
  if (!match) return null;
  const get = parseKeyValues(match.body);
  return { model: get("model"), provider: get("provider"), base_url: get("base_url") };
};

export const removeModelBlock = (yaml) => {
  const block = findBlockSpan(yaml, "model", 0, 1);
  if (block) return stripLeadingNewlines(replaceSpan(yaml, block, ""));
  const scalar = findScalarLineSpan(yaml, "model");
  if (scalar) return stripLeadingNewlines(replaceSpan(yaml, scalar, ""));
  return yaml;
};

// .env helpers — upsert/remove single KEY=VALUE line (literal prefix match, no RegExp)
export const upsertEnvVar = (envText, key, value) => {
  const prefix = `${key}=`;
  const replacement = `${key}=${value}`;
  let pos = 0;
  while (pos < envText.length) {
    const nlIdx = envText.indexOf("\n", pos);
    const lineEnd = nlIdx === -1 ? envText.length : nlIdx;
    const rawLine = envText.slice(pos, lineEnd);
    const hasCr = rawLine.endsWith("\r");
    const line = hasCr ? rawLine.slice(0, -1) : rawLine;
    if (line.startsWith(prefix)) {
      return `${envText.slice(0, pos)}${replacement}${hasCr ? "\r" : ""}${envText.slice(lineEnd)}`;
    }
    if (nlIdx === -1) break;
    pos = nlIdx + 1;
  }
  return envText.length > 0 && !envText.endsWith("\n") ? `${envText}\n${replacement}\n` : `${envText}${replacement}\n`;
};

export const removeEnvVar = (envText, key) => {
  const prefix = `${key}=`;
  let pos = 0;
  while (pos < envText.length) {
    const nlIdx = envText.indexOf("\n", pos);
    const lineEndWithNl = nlIdx === -1 ? envText.length : nlIdx + 1;
    let line = envText.slice(pos, nlIdx === -1 ? envText.length : nlIdx);
    if (line.endsWith("\r")) line = line.slice(0, -1);
    if (line.startsWith(prefix)) {
      return `${envText.slice(0, pos)}${envText.slice(lineEndWithNl)}`;
    }
    if (nlIdx === -1) break;
    pos = lineEndWithNl;
  }
  return envText;
};

// Detect IR-Gateway by base_url containing localhost/127.0.0.1 or matching tunnel URL
export const has9RouterConfig = (modelCfg) => {
  if (!modelCfg?.base_url) return false;
  return modelCfg.provider === "custom" && /localhost|127\.0\.0\.1|0\.0\.0\.0/.test(modelCfg.base_url);
};

// A block IR-Gateway wrote (provider "custom") regardless of endpoint — covers tunnel URLs,
// so reset/bulk logic can find them even when base_url is not localhost.
export const isCustomBlock = (cfg) => cfg?.provider === "custom";

// ── stt: audio transcription via IR-Gateway ──────────────────────────────────────────
// Hermes runs voice messages / audio attachments through `stt.provider`; the "openai"
// backend is OpenAI-SDK-shaped and honours stt.openai.base_url + stt.openai.api_key as
// endpoint overrides (tools/transcription_cloud.py `_direct_openai_credentials`), and
// load_config() expands the ${OPENAI_API_KEY} reference from the profile's .env. Pointing
// it at IR-Gateway's /v1/audio/transcriptions routes every transcription through the proxy:
//
//   stt:
//     enabled: true
//     provider: "openai"
//     openai:
//       model: "groq/whisper-large-v3"   # provider-qualified — IR-Gateway routes on it
//       base_url: "http://127.0.0.1:10128/v1"
//       api_key: ${OPENAI_API_KEY}

const stripYamlQuotes = (value) => value.replace(/^[ \t]*["']|["'][ \t]*$/g, "").trim();

// Current stt wiring back to fields (best-effort, simple key:value). Returns null when
// there is no top-level stt block. `model`/`base_url`/`api_key` read the "openai" sub-block
// — the backend our override targets; sibling settings (language, local, ...) are ignored.
export const parseSttBlock = (yaml) => {
  const match = findBlockSpan(yaml, "stt", 0, 1);
  if (!match) return null;
  const lines = match.body.split(/\r?\n/);
  const direct = {};
  const openai = {};
  let current = null;
  for (const line of lines) {
    if (/^  \S/.test(line)) {
      const kv = line.match(/^  ([A-Za-z0-9_]+):[ \t]*(.*)$/);
      current = null;
      if (kv && kv[2] !== "") direct[kv[1]] = stripYamlQuotes(kv[2]);
      else if (kv) current = kv[1]; // valueless key = sub-block head
    } else if (current === "openai" && /^ {4,}\S/.test(line)) {
      const kv = line.match(/^ {4,}([A-Za-z0-9_]+):[ \t]*(.*)$/);
      if (kv && kv[2] !== "") openai[kv[1]] = stripYamlQuotes(kv[2]);
    }
  }
  return {
    enabled: direct.enabled ?? null,
    provider: direct.provider ?? null,
    model: openai.model ?? null,
    base_url: openai.base_url ?? null,
    api_key: openai.api_key ?? null,
  };
};

// The stt wiring this card wrote: openai backend + the profile key reference. The api_key
// reference is the fingerprint — a user's own OpenAI audio setup keeps their own key (or
// none), while ours always points at the OPENAI_API_KEY line we upsert in .env. base_url
// may be a tunnel URL, so no localhost test here (same reasoning as isCustomBlock).
export const is9RouterStt = (cfg) =>
  cfg?.provider === "openai" && !!cfg?.base_url && cfg?.api_key === STT_API_KEY_REF;

export const buildSttBlock = (model, baseUrl) =>
  `stt:\n  enabled: true\n  provider: "openai"\n  openai:\n    model: "${model}"\n    base_url: "${baseUrl}"\n    api_key: ${STT_API_KEY_REF}\n`;

function upsertIndentedLine(body, indentSpaces, key, value) {
  const prefix = `${" ".repeat(indentSpaces)}${key}:`;
  const replacement = `${" ".repeat(indentSpaces)}${key}: ${value}`;
  let pos = 0;
  while (pos < body.length) {
    const nlIdx = body.indexOf("\n", pos);
    const lineEnd = nlIdx === -1 ? body.length : nlIdx;
    const rawLine = body.slice(pos, lineEnd);
    const hasCr = rawLine.endsWith("\r");
    const line = hasCr ? rawLine.slice(0, -1) : rawLine;
    if (line.startsWith(prefix)) {
      return `${body.slice(0, pos)}${replacement}${hasCr ? "\r" : ""}${body.slice(lineEnd)}`;
    }
    if (nlIdx === -1) break;
    pos = nlIdx + 1;
  }
  const head = `${replacement}\n`;
  return body.length > 0 && !body.endsWith("\n") ? `${body}\n${head}` : `${body}${head}`;
}

function removeIndentedLine(body, indentSpaces, key, expectedValue = null) {
  const prefix = `${" ".repeat(indentSpaces)}${key}:`;
  let pos = 0;
  while (pos < body.length) {
    const nlIdx = body.indexOf("\n", pos);
    const lineEndWithNl = nlIdx === -1 ? body.length : nlIdx + 1;
    let line = body.slice(pos, nlIdx === -1 ? body.length : nlIdx);
    if (line.endsWith("\r")) line = line.slice(0, -1);

    if (line.startsWith(prefix)) {
      if (expectedValue !== null) {
        const cleaned = stripYamlQuotes(line.slice(prefix.length));
        if (cleaned !== expectedValue) {
          if (nlIdx === -1) break;
          pos = lineEndWithNl;
          continue;
        }
      }
      return `${body.slice(0, pos)}${body.slice(lineEndWithNl)}`;
    }
    if (nlIdx === -1) break;
    pos = lineEndWithNl;
  }
  return body;
}

// Replace-or-append `    key: value` inside the stt "openai" sub-block; creates the
// sub-block when absent. Scoped to the sub-block so sibling sections (stt.local.model)
// can never be touched by the replace.
const upsertSttOpenai = (body, key, value) => {
  const sub = findBlockSpan(body, "openai", 2, 4);
  if (!sub) {
    const block = `  openai:\n    ${key}: ${value}\n`;
    return body.length > 0 && !body.endsWith("\n") ? `${body}\n${block}` : `${body}${block}`;
  }
  const subBody = upsertIndentedLine(sub.body, 4, key, value);
  return replaceSpan(body, sub, `  openai:\n${subBody}`);
};

// Write the 9router STT wiring, preserving every sibling setting the user already has
// (language, local model, echo_transcripts, ...). Upserts the openai backend keys only.
export const upsertStt9Router = (yaml, model, baseUrl) => {
  const sttSpan = findBlockSpan(yaml, "stt", 0, 1);
  if (!sttSpan) {
    const prefix = yaml.length === 0 ? "" : yaml.endsWith("\n") ? yaml : `${yaml}\n`;
    return `${prefix}${buildSttBlock(model, baseUrl)}`;
  }
  let body = sttSpan.body;
  body = upsertIndentedLine(body, 2, "enabled", "true");
  body = upsertIndentedLine(body, 2, "provider", `"openai"`);
  body = upsertSttOpenai(body, "model", `"${model}"`);
  body = upsertSttOpenai(body, "base_url", `"${baseUrl}"`);
  body = upsertSttOpenai(body, "api_key", STT_API_KEY_REF);
  return replaceSpan(yaml, sttSpan, `stt:\n${body}`);
};

// Drop only the keys the wiring above writes — enabled (only when true, the default),
// provider (only when "openai") and the openai model/base_url/api_key trio. Anything the
// user owns (language, local, an explicit provider choice) survives. Returns to Hermes'
// STT autodetect ladder rather than remembering a pre-existing provider: the original
// api_key line was already replaced by the upsert, so there is nothing to restore.
export const removeStt9Router = (yaml) => {
  const sttSpan = findBlockSpan(yaml, "stt", 0, 1);
  if (!sttSpan) return yaml;
  let body = sttSpan.body;
  body = removeIndentedLine(body, 2, "enabled", "true");
  body = removeIndentedLine(body, 2, "provider", "openai");
  const sub = findBlockSpan(body, "openai", 2, 4);
  if (sub) {
    let subBody = sub.body;
    for (const key of ["model", "base_url", "api_key"]) {
      subBody = removeIndentedLine(subBody, 4, key);
    }
    body = replaceSpan(body, sub, subBody.trim() === "" ? "" : `  openai:\n${subBody}`);
  }
  if (body.trim() === "") return stripLeadingNewlines(replaceSpan(yaml, sttSpan, ""));
  return replaceSpan(yaml, sttSpan, `stt:\n${body}`);
};
