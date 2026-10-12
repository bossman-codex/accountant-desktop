import { useId, useRef, type KeyboardEvent } from "react";
import { Icon } from "../components/Icon";

export interface SearchInputProps {
  id?: string;
  /** Accessible name; visually hidden by default. */
  label?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

/** Compact search box. Escape or the clear button empties it. */
export function SearchInput({
  id,
  label = "Search",
  value,
  onChange,
  placeholder = "Search",
  disabled,
  className,
}: SearchInputProps) {
  const generated = useId();
  const inputId = id ?? `search-${generated}`;
  const inputRef = useRef<HTMLInputElement>(null);
  const clear = () => {
    onChange("");
    inputRef.current?.focus();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape" && value !== "") {
      event.preventDefault();
      event.stopPropagation();
      clear();
    }
  };
  return (
    <span
      className={[
        "input input--search",
        disabled ? "input--disabled" : "",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <label htmlFor={inputId} className="visually-hidden">
        {label}
      </label>
      <span className="input__adornment" aria-hidden="true">
        <Icon name="search" />
      </span>
      <input
        ref={inputRef}
        id={inputId}
        className="input__control"
        type="search"
        value={value}
        placeholder={placeholder}
        disabled={disabled}
        autoComplete="off"
        spellCheck={false}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={onKeyDown}
      />
      {value !== "" && !disabled ? (
        <button
          type="button"
          className="input__button"
          aria-label={`Clear ${label.toLowerCase()}`}
          onClick={clear}
        >
          <Icon name="close" />
        </button>
      ) : null}
    </span>
  );
}
