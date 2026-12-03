import { CURRENCIES } from "@/lib/currencies";

/** Dropdown instead of free text. A legacy code that isn't in the list is still shown so editing never silently changes it. */
export function CurrencySelect({ id, name, defaultValue, required = true }: { id: string; name: string; defaultValue: string; required?: boolean }) {
  const known = CURRENCIES.some((c) => c.code === defaultValue);
  return (
    <select id={id} name={name} defaultValue={defaultValue} required={required} className="input">
      {!known && <option value={defaultValue}>{defaultValue}</option>}
      {CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.code} — {c.name}</option>)}
    </select>
  );
}
