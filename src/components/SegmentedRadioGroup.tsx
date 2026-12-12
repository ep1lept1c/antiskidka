import { useRef } from 'react';

export interface RadioOption<T extends string> {
  value: T;
  label: string;
}

interface SegmentedRadioGroupProps<T extends string> {
  options: readonly RadioOption<T>[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  className?: string;
  style?: React.CSSProperties;
}

export function SegmentedRadioGroup<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  ariaLabelledBy,
  className = 'horizon-switch',
  style,
}: SegmentedRadioGroupProps<T>) {
  const buttonRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const selectIndex = (index: number) => {
    const wrapped = (index + options.length) % options.length;
    const option = options[wrapped];
    if (!option) return;
    onChange(option.value);
    buttonRefs.current[wrapped]?.focus();
  };

  return (
    <div
      className={className}
      role="radiogroup"
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      style={style}
    >
      {options.map((opt, idx) => {
        const checked = opt.value === value;
        return (
          <button
            key={opt.value}
            ref={(el) => {
              buttonRefs.current[idx] = el;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            className={`seg-btn${checked ? ' seg-btn--active' : ''}`}
            onClick={() => onChange(opt.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
                e.preventDefault();
                selectIndex(idx + 1);
              } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
                e.preventDefault();
                selectIndex(idx - 1);
              } else if (e.key === 'Home') {
                e.preventDefault();
                selectIndex(0);
              } else if (e.key === 'End') {
                e.preventDefault();
                selectIndex(options.length - 1);
              }
            }}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
