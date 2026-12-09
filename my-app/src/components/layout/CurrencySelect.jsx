import { useEffect, useId, useRef, useState } from "react";
import { CURRENCIES } from "../../lib/currency";
import "../../style/CurrencySelect.css";

export default function CurrencySelect({ value, onChange, disabled = false, label = "Валюта" }) {
  const id = useId();
  const root = useRef(null);
  const selectedIndex = CURRENCIES.findIndex(({ code }) => code === value);
  const selected = CURRENCIES[selectedIndex];
  const [active, setActive] = useState(null);
  const open = active !== null && !disabled;

  useEffect(() => {
    if (!open) return;
    function dismiss(event) {
      if (!root.current?.contains(event.target)) setActive(null);
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);

  function choose(index) {
    const { code } = CURRENCIES[index];
    setActive(null);
    if (code !== value) onChange(code);
  }

  function onKeyDown(event) {
    const { key } = event;
    const last = CURRENCIES.length - 1;
    if (key === "ArrowDown" || key === "ArrowUp") {
      event.preventDefault();
      const step = key === "ArrowDown" ? 1 : -1;
      const start = selectedIndex < 0 && step < 0 ? last : Math.max(0, selectedIndex);
      setActive(open ? Math.min(last, Math.max(0, active + step)) : start);
    } else if (open && (key === "Home" || key === "End")) {
      event.preventDefault();
      setActive(key === "Home" ? 0 : last);
    } else if (open && (key === "Enter" || key === " ")) {
      event.preventDefault();
      choose(active);
    } else if (open && key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setActive(null);
    }
  }

  return (
    <div className="currency-select" ref={root}>
      <button type="button" className="currency-select-trigger" role="combobox"
        aria-label={selected ? `${label}: ${selected.code} — ${selected.name}` : label}
        aria-expanded={open} aria-controls={`${id}-options`}
        aria-activedescendant={open ? `${id}-${active}` : undefined}
        disabled={disabled} onBlur={() => setActive(null)} onKeyDown={onKeyDown}
        onClick={() => setActive(open ? null : Math.max(0, selectedIndex))}>
        {selected ? (
          <>
            <span className="currency-select-badge" aria-hidden="true">{selected.symbol}</span>
            <span className="currency-select-caption"><b>{selected.code}</b><span>{selected.name}</span></span>
          </>
        ) : <span>Выберите валюту</span>}
        <svg className="currency-select-chevron" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <ul className="currency-select-options" id={`${id}-options`} role="listbox" aria-label={label} hidden={!open}>
        {CURRENCIES.map(({ code, name, symbol }, index) => (
          <li key={code} id={`${id}-${index}`} role="option" aria-selected={value === code}
            className={index === active ? "is-active" : undefined}
            onPointerDown={(event) => event.preventDefault()} onClick={() => choose(index)}>
            <span className="currency-select-badge" aria-hidden="true">{symbol}</span>
            <span className="currency-select-caption"><b>{code}</b><span>{name}</span></span>
            {value === code && <span className="currency-select-check" aria-hidden="true">✓</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}
