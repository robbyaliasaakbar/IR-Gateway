"use client";

import { useState, useEffect } from "react";
import Modal from "./Modal";
import Input from "./Input";
import Button from "./Button";
import ModelSelectModal from "./ModelSelectModal";
import { splitProviderAccountTag } from "@/shared/utils/accountIsolation";
import { THINKING_SUFFIX_OPTIONS, NUMERIC_EFFORT_MAP } from "@/shared/constants/modelReasoning";
import { parseComboSeatModel, formatComboSeatModel } from "@/shared/utils/modelReasoning";
import Icon from "./Icon";

const VALID_NAME_REGEX = /^[a-zA-Z0-9_.\-]+$/;

const THINKING_OPTION_LABELS = {
  default: "Default",
  off: "Off",
  minimal: "Minimal",
  low: "Low",
  medium: "Medium",
  high: "High",
  xhigh: "XHigh",
  max: "Max",
  unlimited: "Unlimited",
};

function parseSeatParts(model) {
  if (typeof model !== "string") return { providerAlias: "", accountTag: null, modelName: "" };
  const slashIdx = model.indexOf("/");
  const prefix = slashIdx !== -1 ? model.slice(0, slashIdx) : model;
  const modelName = slashIdx !== -1 ? model.slice(slashIdx + 1) : "";
  const { providerAlias, accountTag, hasAccountTag } = splitProviderAccountTag(prefix);
  if (!hasAccountTag || !accountTag) {
    return { providerAlias: model, accountTag: null, modelName: "" };
  }
  return { providerAlias, accountTag, modelName };
}

function SeatLabel({ model }) {
  const { baseSeatModel } = parseComboSeatModel(model);
  const seat = parseSeatParts(baseSeatModel);
  if (!seat.accountTag) {
    return <span className="min-w-0 truncate">{baseSeatModel}</span>;
  }
  return (
    <span className="inline-flex min-w-0 items-center gap-0.5">
      <span className="shrink-0">{seat.providerAlias}</span>
      <span className="shrink-0 rounded bg-primary/12 px-1 py-px text-[10px] font-semibold text-primary">
        @{seat.accountTag}
      </span>
      {seat.modelName && (
        <span className="min-w-0 truncate">/{seat.modelName}</span>
      )}
    </span>
  );
}

// Inline editable model item
function ModelItem({ index, model, isFirst, isLast, onEdit, onMoveUp, onMoveDown, onRemove }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(model);
  const [isEditingNumeric, setIsEditingNumeric] = useState(false);
  const [numericDraft, setNumericDraft] = useState("");

  const { baseSeatModel, thinkingValue } = parseComboSeatModel(model);
  const parsedNumValue = /^\d+$/.test(thinkingValue) ? Number(thinkingValue) : null;
  const isNumericThinking = parsedNumValue !== null && parsedNumValue >= 1 && parsedNumValue <= 100;
  const isCustomPresetOption = !isNumericThinking && !THINKING_SUFFIX_OPTIONS.includes(thinkingValue);
  const thinkingSelectValue = isNumericThinking ? "custom_numeric" : thinkingValue;

  const startEditing = () => {
    setDraft(model);
    setEditing(true);
  };
  const commit = () => {
    const trimmed = draft.trim();
    if (trimmed && trimmed !== model) onEdit(trimmed);
    else setDraft(model);
    setEditing(false);
  };
  const handleKeyDown = (e) => {
    if (e.key === "Enter") commit();
    if (e.key === "Escape") { setDraft(model); setEditing(false); }
  };

  const handleThinkingSelectChange = (e) => {
    const nextVal = e.target.value;
    if (nextVal === "custom_numeric") {
      const initialNum = isNumericThinking
        ? parsedNumValue
        : (NUMERIC_EFFORT_MAP[thinkingValue] >= 1 && NUMERIC_EFFORT_MAP[thinkingValue] <= 100
            ? NUMERIC_EFFORT_MAP[thinkingValue]
            : 50);
      setIsEditingNumeric(false);
      setNumericDraft(String(initialNum));
      onEdit(formatComboSeatModel(baseSeatModel, initialNum));
      return;
    }
    setIsEditingNumeric(false);
    onEdit(formatComboSeatModel(baseSeatModel, nextVal));
  };

  return (
    <div className="group flex min-w-0 flex-wrap items-center gap-1.5 rounded-md bg-black/[0.02] px-2 py-1 transition-colors hover:bg-black/[0.04] dark:bg-white/[0.02] dark:hover:bg-white/[0.04] sm:flex-nowrap">
      <span className="text-[10px] font-medium text-text-muted w-3 text-center shrink-0">{index + 1}</span>
      {editing ? (
        <input autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={handleKeyDown}
          className="min-w-0 flex-1 rounded border border-primary/40 bg-white px-1.5 py-0.5 font-mono text-xs text-text-main outline-none dark:bg-black/20" />
      ) : (
        <div
          className="flex min-w-0 flex-1 cursor-text items-center rounded px-1.5 py-0.5 font-mono text-xs text-text-main hover:bg-black/5 dark:hover:bg-white/5"
          onClick={startEditing}
          title={`${model} — Click to edit`}
        >
          <SeatLabel model={baseSeatModel} />
        </div>
      )}
      {!editing && (
        <div className="flex shrink-0 items-center gap-1">
          <select
            aria-label={`Thinking level for ${baseSeatModel}`}
            title="Thinking level for this seat"
            value={thinkingSelectValue}
            onChange={handleThinkingSelectChange}
            className={`rounded border px-1.5 py-0.5 text-[11px] outline-none transition-colors focus:border-primary ${
              thinkingValue !== "default"
                ? "border-brand-500/40 bg-brand-500/8 font-medium text-brand-600 dark:text-brand-300"
                : "border-border/70 bg-surface text-text-muted"
            }`}
          >
            {THINKING_SUFFIX_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {THINKING_OPTION_LABELS[opt] || opt}
              </option>
            ))}
            {isCustomPresetOption && (
              <option value={thinkingValue}>{thinkingValue}</option>
            )}
            <option value="custom_numeric">Numeric (1-100)...</option>
          </select>
          {isNumericThinking && (
            <input
              type="number"
              min={1}
              max={100}
              step={1}
              aria-label={`Numeric thinking effort for ${baseSeatModel}`}
              title="Numeric thinking effort (1-100)"
              value={isEditingNumeric ? numericDraft : String(parsedNumValue)}
              onFocus={() => {
                setIsEditingNumeric(true);
                setNumericDraft(String(parsedNumValue));
              }}
              onChange={(e) => {
                const raw = e.target.value;
                setNumericDraft(raw);
                const trimmed = raw.trim();
                if (/^\d+$/.test(trimmed)) {
                  const n = Number(trimmed);
                  if (n >= 1 && n <= 100) {
                    onEdit(formatComboSeatModel(baseSeatModel, n));
                  }
                }
              }}
              onBlur={() => {
                setIsEditingNumeric(false);
                const trimmed = numericDraft.trim();
                if (!trimmed) return;
                const n = Number(trimmed);
                if (!Number.isFinite(n)) return;
                const clamped = Math.max(1, Math.min(100, Math.round(n)));
                onEdit(formatComboSeatModel(baseSeatModel, clamped));
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  e.currentTarget.blur();
                }
              }}
              className="w-14 shrink-0 rounded border border-border bg-surface px-1.5 py-0.5 text-center font-mono text-[11px] text-text-main outline-none focus:border-primary"
            />
          )}
        </div>
      )}
      <div className="flex shrink-0 items-center gap-0.5">
        <button onClick={onMoveUp} disabled={isFirst}
          className={`p-0.5 rounded ${isFirst ? "text-text-muted/20 cursor-not-allowed" : "text-text-muted hover:text-primary hover:bg-black/5 dark:hover:bg-white/5"}`} title="Move up">
          <Icon name="arrow_upward" className="text-[12px]" />
        </button>
        <button onClick={onMoveDown} disabled={isLast}
          className={`p-0.5 rounded ${isLast ? "text-text-muted/20 cursor-not-allowed" : "text-text-muted hover:text-primary hover:bg-black/5 dark:hover:bg-white/5"}`} title="Move down">
          <Icon name="arrow_downward" className="text-[12px]" />
        </button>
      </div>
      <button onClick={onRemove} className="p-0.5 hover:bg-red-500/10 rounded text-text-muted hover:text-red-500 transition-all" title="Remove">
        <Icon name="close" className="text-[12px]" />
      </button>
    </div>
  );
}

// Reusable Combo create/edit modal. forcePrefix auto-prepends to name.
export default function ComboFormModal({ isOpen, combo, onClose, onSave, activeProviders, kindFilter = null, forcePrefix = "", title }) {
  // Strip prefix when editing existing combo so user only edits suffix
  const initialName = combo?.name
    ? (forcePrefix && combo.name.startsWith(forcePrefix) ? combo.name.slice(forcePrefix.length) : combo.name)
    : "";
  const [name, setName] = useState(initialName);
  const [models, setModels] = useState(combo?.models || []);
  const [showModelSelect, setShowModelSelect] = useState(false);
  const [saving, setSaving] = useState(false);
  const [nameError, setNameError] = useState("");
  const [modelAliases, setModelAliases] = useState({});

  useEffect(() => {
    if (!isOpen) return;
    fetch("/api/models/alias").then((r) => r.ok ? r.json() : null).then((d) => d && setModelAliases(d.aliases || {})).catch(() => {});
  }, [isOpen]);

  const validateName = (value) => {
    if (!value.trim()) { setNameError("Name is required"); return false; }
    const full = forcePrefix + value;
    if (!VALID_NAME_REGEX.test(full)) { setNameError("Only letters, numbers, -, _ and . allowed"); return false; }
    setNameError("");
    return true;
  };

  const handleNameChange = (e) => {
    let value = e.target.value;
    // If user types prefix manually, strip it (we always prepend)
    if (forcePrefix && value.startsWith(forcePrefix)) value = value.slice(forcePrefix.length);
    setName(value);
    if (value) validateName(value); else setNameError("");
  };

  const handleAddModel = (model) => {
    const value = model?.value;
    if (!value) return;
    const base = parseComboSeatModel(value).baseSeatModel;
    setModels((prev) =>
      prev.some((m) => parseComboSeatModel(m).baseSeatModel === base)
        ? prev
        : [...prev, value]
    );
  };
  const handleDeselectModel = (model) => {
    const value = model?.value;
    if (!value) return;
    const base = parseComboSeatModel(value).baseSeatModel;
    setModels((prev) => prev.filter((m) => parseComboSeatModel(m).baseSeatModel !== base));
  };
  const baseAddedModelValues = models
    .map((m) => parseComboSeatModel(m).baseSeatModel)
    .filter(Boolean);
  const handleRemoveModel = (i) => setModels(models.filter((_, idx) => idx !== i));
  const handleMoveUp = (i) => {
    if (i === 0) return;
    const a = [...models]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; setModels(a);
  };
  const handleMoveDown = (i) => {
    if (i === models.length - 1) return;
    const a = [...models]; [a[i], a[i + 1]] = [a[i + 1], a[i]]; setModels(a);
  };

  const handleSave = async () => {
    if (!validateName(name)) return;
    setSaving(true);
    await onSave({ name: forcePrefix + name.trim(), models });
    setSaving(false);
  };

  const isEdit = !!combo;

  return (
    <>
      <Modal isOpen={isOpen} onClose={onClose} size="lg" title={title || (isEdit ? "Edit Combo" : "Create Combo")}>
        <div className="flex flex-col gap-3">
          <div>
            {forcePrefix ? (
              <>
                <label className="text-sm font-medium mb-1 block">Combo Name</label>
                <div className="flex items-stretch">
                  <span className="inline-flex items-center px-2 rounded-l border border-r-0 border-black/10 dark:border-white/10 bg-black/[0.04] dark:bg-white/[0.04] text-text-muted font-mono text-sm">{forcePrefix}</span>
                  <input value={name} onChange={handleNameChange} placeholder="my-combo"
                    className="flex-1 min-w-0 rounded-r border border-black/10 dark:border-white/10 bg-white dark:bg-black/20 px-2 py-1.5 font-mono text-sm outline-none focus:border-primary" />
                </div>
                {nameError && <p className="text-[11px] text-red-500 mt-0.5">{nameError}</p>}
              </>
            ) : (
              <Input label="Combo Name" value={name} onChange={handleNameChange} placeholder="my-combo" error={nameError} />
            )}
            <p className="text-[10px] text-text-muted mt-0.5">
              {forcePrefix ? `Auto-prefixed with "${forcePrefix}". ` : ""}Only letters, numbers, -, _ and . allowed
            </p>
          </div>

          <div>
            <label className="text-sm font-medium mb-1.5 block">Models</label>
            {models.length === 0 ? (
              <div className="text-center py-4 border border-dashed border-black/10 dark:border-white/10 rounded-lg bg-black/[0.01] dark:bg-white/[0.01]">
                <Icon name="layers" className="text-text-muted text-xl mb-1" />
                <p className="text-xs text-text-muted">No models added yet</p>
              </div>
            ) : (
              <div className="flex max-h-[55vh] min-w-0 flex-col gap-1 overflow-y-auto sm:max-h-[350px]">
                {models.map((model, index) => (
                  <ModelItem key={index} index={index} model={model}
                    isFirst={index === 0} isLast={index === models.length - 1}
                    onEdit={(v) => { const a = [...models]; a[index] = v; setModels(a); }}
                    onMoveUp={() => handleMoveUp(index)}
                    onMoveDown={() => handleMoveDown(index)}
                    onRemove={() => handleRemoveModel(index)} />
                ))}
              </div>
            )}
            <button onClick={() => setShowModelSelect(true)}
              className="w-full mt-2 py-2 border border-dashed border-black/10 dark:border-white/10 rounded-lg text-xs text-primary font-medium hover:text-primary hover:border-primary/50 transition-colors flex items-center justify-center gap-1">
              <Icon name="add" className="text-[16px]" />
              Add Model
            </button>
          </div>

          <div className="flex flex-col gap-2 pt-1 sm:flex-row">
            <Button onClick={onClose} variant="ghost" fullWidth size="sm">Cancel</Button>
            <Button onClick={handleSave} fullWidth size="sm" disabled={!name.trim() || !!nameError || saving}>
              {saving ? "Saving..." : isEdit ? "Save" : "Create"}
            </Button>
          </div>
        </div>
      </Modal>

      {showModelSelect && (
        <ModelSelectModal isOpen={showModelSelect} onClose={() => setShowModelSelect(false)}
          onSelect={handleAddModel} onDeselect={handleDeselectModel}
          onSelectBatch={(items) => {
            const vals = items.map((m) => m?.value || m?.name || m).filter(Boolean);
            setModels((prev) => {
              const seenBases = new Set(prev.map((m) => parseComboSeatModel(m).baseSeatModel));
              const next = [...prev];
              for (const val of vals) {
                const base = parseComboSeatModel(val).baseSeatModel;
                if (!seenBases.has(base)) {
                  seenBases.add(base);
                  next.push(val);
                }
              }
              return next;
            });
          }}
          onDeselectBatch={(items) => {
            const bases = new Set(
              items
                .map((m) => m?.value || m?.name || m)
                .filter(Boolean)
                .map((val) => parseComboSeatModel(val).baseSeatModel)
            );
            setModels((prev) => prev.filter((m) => !bases.has(parseComboSeatModel(m).baseSeatModel)));
          }}
          activeProviders={activeProviders} modelAliases={modelAliases}
          title="Add Model to Combo" kindFilter={kindFilter}
          addedModelValues={baseAddedModelValues} closeOnSelect={false} />
      )}
    </>
  );
}
