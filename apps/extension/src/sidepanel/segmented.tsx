/**
 * segmented.tsx — the side panel's choice of a few options, one row of
 * buttons acting as radios (screenshot style, Settings).
 */

export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  disabled = false,
}: {
  label: string;
  options: { id: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      style={{
        display: "grid",
        gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))`,
        gap: 4,
        padding: 3,
        borderRadius: 12,
        background: "var(--surface-base)",
        border: "1px solid var(--border-hairline)",
        opacity: disabled ? 0.45 : 1,
      }}
    >
      {options.map((option) => {
        const active = option.id === value;
        return (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={disabled}
            onClick={() => onChange(option.id)}
            style={{
              height: 28,
              borderRadius: 9,
              border: 0,
              fontSize: 12,
              fontWeight: 500,
              background: active ? "rgba(167,139,250,0.18)" : "transparent",
              color: active ? "var(--accent-violet)" : "var(--text-muted)",
              cursor: disabled ? "default" : "pointer",
              transition: "background 180ms var(--ease-morph), color 180ms var(--ease-morph)",
            }}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
