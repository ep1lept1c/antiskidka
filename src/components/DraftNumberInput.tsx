import { useEffect, useState } from 'react';

interface DraftNumberInputProps {
  id?: string;
  className?: string;
  ariaLabel?: string;
  value: number | null;
  min: number;
  max: number;
  step?: number;
  placeholder?: string;
  allowEmpty?: boolean;
  /** Multiplier between stored numeric value and displayed value (e.g., 100 for percentages) */
  scale?: number;
  maxDecimals?: number;
  onCommit: (next: number | null) => void;
}

function formatDraftValue(value: number | null, scale: number, maxDecimals: number): string {
  if (value === null || !Number.isFinite(value)) return '';
  const scaled = Number((value * scale).toPrecision(12));
  const rounded = Number(scaled.toFixed(maxDecimals));
  return String(rounded);
}

export function DraftNumberInput({
  id,
  className,
  ariaLabel,
  value,
  min,
  max,
  step = 1,
  placeholder,
  allowEmpty = false,
  scale = 1,
  maxDecimals = 1,
  onCommit,
}: DraftNumberInputProps) {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(() => formatDraftValue(value, scale, maxDecimals));

  useEffect(() => {
    if (!focused) {
      setDraft(formatDraftValue(value, scale, maxDecimals));
    }
  }, [value, scale, maxDecimals, focused]);

  const commitText = (raw: string) => {
    const trimmed = raw.trim().replace(',', '.');
    if (trimmed === '') {
      if (allowEmpty) {
        onCommit(null);
      } else {
        setDraft(formatDraftValue(value, scale, maxDecimals));
      }
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      setDraft(formatDraftValue(value, scale, maxDecimals));
      return;
    }
    const clampedDisplay = Math.min(max, Math.max(min, parsed));
    const stored = Number((clampedDisplay / scale).toPrecision(12));
    onCommit(stored);
    setDraft(formatDraftValue(stored, scale, maxDecimals));
  };

  return (
    <input
      id={id}
      type="text"
      inputMode={maxDecimals > 0 ? 'decimal' : 'numeric'}
      className={className}
      aria-label={ariaLabel}
      placeholder={placeholder}
      value={draft}
      onFocus={() => setFocused(true)}
      onChange={(e) => {
        const nextText = e.target.value;
        setDraft(nextText);
        const trimmed = nextText.trim().replace(',', '.');
        if (trimmed === '') {
          if (allowEmpty) onCommit(null);
          return;
        }
        // Only live-commit if the complete typed number is already inside [min, max],
        // so typing "4500" one digit at a time ("4" -> "45" -> "450" -> "4500") never clamps mid-keystroke.
        if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) {
          const parsed = Number(trimmed);
          if (Number.isFinite(parsed) && parsed >= min && parsed <= max) {
            onCommit(Number((parsed / scale).toPrecision(12)));
          }
        }
      }}
      onBlur={() => {
        setFocused(false);
        commitText(draft);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          commitText(draft);
          (e.currentTarget as HTMLInputElement).blur();
        } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          const base = Number(draft.replace(',', '.'));
          const cur = Number.isFinite(base) ? base : min;
          const next = Math.min(max, Math.max(min, cur + (e.key === 'ArrowUp' ? step : -step)));
          const stored = Number((next / scale).toPrecision(12));
          onCommit(stored);
          setDraft(formatDraftValue(stored, scale, maxDecimals));
        }
      }}
    />
  );
}
