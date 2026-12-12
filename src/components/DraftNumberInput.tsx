import { useEffect, useRef, useState } from 'react';

interface DraftNumberInputProps {
  id?: string;
  className?: string;
  style?: React.CSSProperties;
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
  /** External scenario revision key — invalidates any focused/pending draft on scenario switch (P1-E) */
  resetKey?: number;
  onCommit: (next: number | null) => void;
}

function formatDraftValue(value: number | null, scale: number, maxDecimals: number): string {
  if (value === null || !Number.isFinite(value)) return '';
  const scaled = Number((value * scale).toPrecision(12));
  // Preserve real sub-display precision if supplied via URL (up to 2 extra decimals) so display never hides state
  const roundedDefault = Number(scaled.toFixed(maxDecimals));
  if (Math.abs(scaled - roundedDefault) <= 1e-6) {
    return String(roundedDefault);
  }
  const extendedDecimals = Math.min(maxDecimals + 2, 4);
  return String(Number(scaled.toFixed(extendedDecimals)));
}

function isSameNumber(a: number | null, b: number | null): boolean {
  if (a === null || b === null) return a === b;
  return Math.abs(a - b) <= 1e-12;
}

function quantizeToStored(clampedDisplay: number, scale: number, maxDecimals: number): number {
  const quantizedDisplay = Number(clampedDisplay.toFixed(maxDecimals));
  return Number((quantizedDisplay / scale).toPrecision(12));
}

export function DraftNumberInput({
  id,
  className,
  style,
  ariaLabel,
  value,
  min,
  max,
  step = 1,
  placeholder,
  allowEmpty = false,
  scale = 1,
  maxDecimals = 1,
  resetKey = 0,
  onCommit,
}: DraftNumberInputProps) {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(() => formatDraftValue(value, scale, maxDecimals));
  const dirtyRef = useRef(false);
  const focusRevisionRef = useRef(resetKey);
  const lastResetKeyRef = useRef(resetKey);

  // Immediately invalidate any in-flight draft when the external scenario changes (P1-E)
  useEffect(() => {
    if (lastResetKeyRef.current !== resetKey) {
      lastResetKeyRef.current = resetKey;
      dirtyRef.current = false;
      setFocused(false);
      setDraft(formatDraftValue(value, scale, maxDecimals));
      return;
    }
    if (!focused) {
      setDraft(formatDraftValue(value, scale, maxDecimals));
    }
  }, [value, scale, maxDecimals, focused, resetKey]);

  const emitIfChanged = (nextStored: number | null) => {
    if (!isSameNumber(nextStored, value)) {
      onCommit(nextStored);
    }
  };

  const commitText = (raw: string) => {
    const trimmed = raw.trim().replace(',', '.');
    if (trimmed === '') {
      if (allowEmpty) {
        emitIfChanged(null);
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
    const stored = quantizeToStored(clampedDisplay, scale, maxDecimals);
    emitIfChanged(stored);
    setDraft(formatDraftValue(stored, scale, maxDecimals));
  };

  return (
    <input
      id={id}
      type="text"
      inputMode={maxDecimals > 0 ? 'decimal' : 'numeric'}
      className={className}
      style={style}
      aria-label={ariaLabel}
      placeholder={placeholder}
      value={draft}
      onFocus={() => {
        focusRevisionRef.current = resetKey;
        dirtyRef.current = false;
        setFocused(true);
      }}
      onChange={(e) => {
        const nextText = e.target.value;
        focusRevisionRef.current = resetKey;
        dirtyRef.current = true;
        setDraft(nextText);
        const trimmed = nextText.trim().replace(',', '.');
        if (trimmed === '') {
          if (allowEmpty) emitIfChanged(null);
          return;
        }
        // Only live-commit if the complete typed number is already inside [min, max]
        // and within maxDecimals precision, so typing "4500" never clamps mid-keystroke
        // and typing "14.96" quantizes cleanly on commit without hiding precision.
        if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) {
          const fracDigits = trimmed.includes('.') ? trimmed.split('.')[1]!.length : 0;
          const parsed = Number(trimmed);
          if (
            Number.isFinite(parsed) &&
            parsed >= min &&
            parsed <= max &&
            fracDigits <= maxDecimals
          ) {
            emitIfChanged(quantizeToStored(parsed, scale, maxDecimals));
          }
        }
      }}
      onBlur={() => {
        setFocused(false);
        // Reject stale blur commits after external scenario switch or unchanged focus/blur (P1-E, P2.2)
        if (!dirtyRef.current || focusRevisionRef.current !== resetKey) {
          dirtyRef.current = false;
          setDraft(formatDraftValue(value, scale, maxDecimals));
          return;
        }
        dirtyRef.current = false;
        commitText(draft);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          if (dirtyRef.current && focusRevisionRef.current === resetKey) {
            dirtyRef.current = false;
            commitText(draft);
          }
          (e.currentTarget as HTMLInputElement).blur();
        } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          focusRevisionRef.current = resetKey;
          dirtyRef.current = true;
          const base = Number(draft.replace(',', '.'));
          const cur = Number.isFinite(base) ? base : min;
          const next = Math.min(max, Math.max(min, cur + (e.key === 'ArrowUp' ? step : -step)));
          const stored = quantizeToStored(next, scale, maxDecimals);
          emitIfChanged(stored);
          setDraft(formatDraftValue(stored, scale, maxDecimals));
        }
      }}
    />
  );
}
