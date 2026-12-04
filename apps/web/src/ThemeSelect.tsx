import { useState } from "react";
import type { ThemeChoice } from "./theme.ts";

const options: [ThemeChoice, string][] = [
  ["system", "System"],
  ["light", "Light"],
  ["dark", "Dark"],
];

function isThemeChoice(value: string): value is ThemeChoice {
  return options.some(([choice]) => choice === value);
}

/** The select "Theme" of specs/product/theme.md. */
export function ThemeSelect({
  initial,
  onChoose,
}: {
  initial: ThemeChoice;
  onChoose: (choice: ThemeChoice) => void;
}) {
  const [choice, setChoice] = useState(initial);
  return (
    <div className="theme">
      <label htmlFor="theme-choice">Theme</label>
      <select
        id="theme-choice"
        value={choice}
        onChange={(event) => {
          const next = event.target.value;
          if (isThemeChoice(next)) {
            setChoice(next);
            onChoose(next);
          }
        }}
      >
        {options.map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </div>
  );
}
