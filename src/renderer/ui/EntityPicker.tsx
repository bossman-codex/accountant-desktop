import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from "react";
import { Icon } from "../components/Icon";
import { Field } from "./Field";
import { Popover } from "./Popover";

/**
 * An option is an internal identifier plus what people see. The id is never
 * rendered as the primary text; a future account might be a UUID internally
 * and "4000 — Sales Revenue" on screen.
 */
export interface EntityOption {
  id: string;
  label: string;
  secondary?: string;
  disabled?: boolean;
}

export interface EntityPickerProps {
  id?: string;
  label: string;
  /** Selected option id, or null. */
  value: string | null;
  options: readonly EntityOption[];
  onChange: (id: string | null, option: EntityOption | null) => void;
  placeholder?: string;
  help?: string;
  error?: string | null;
  required?: boolean;
  disabled?: boolean;
  loading?: boolean;
  hideLabel?: boolean;
  /** Text shown when nothing matches the query. */
  emptyState?: ReactNode;
  /** Optional action offered when nothing matches (future "create" hooks). */
  emptyAction?: { label: string; onSelect: (query: string) => void };
  filter?: (option: EntityOption, query: string) => boolean;
  variant?: "default" | "cell";
  className?: string;
  inputRef?: Ref<HTMLInputElement>;
  "aria-label"?: string;
  "data-grid-cell"?: string;
}

function defaultFilter(option: EntityOption, query: string): boolean {
  const needle = query.trim().toLowerCase();
  return (
    option.label.toLowerCase().includes(needle) ||
    (option.secondary?.toLowerCase().includes(needle) ?? false)
  );
}

function firstEnabled(
  options: readonly EntityOption[],
  from = 0,
  step = 1,
): number {
  for (let i = from; i >= 0 && i < options.length; i += step)
    if (!options[i]!.disabled) return i;
  return -1;
}

/**
 * Searchable single-select combobox. Typing filters; Arrow keys move the
 * highlight; Enter selects; Escape closes and restores the selected label;
 * Tab/blur commits the highlighted match (or clears when the text was
 * deleted) and then lets focus move on. Keys the picker does not consume
 * bubble to the surrounding grid or dialog.
 */
export function EntityPicker({
  id,
  label,
  value,
  options,
  onChange,
  placeholder,
  help,
  error,
  required,
  disabled,
  loading,
  hideLabel,
  emptyState,
  emptyAction,
  filter = defaultFilter,
  variant = "default",
  className,
  inputRef,
  ...rest
}: EntityPickerProps) {
  const generated = useId();
  const listId = `picker-${generated}-list`;
  const [open, setOpen] = useState(false);
  /** null while showing the selected label; a string while the user edits. */
  const [query, setQuery] = useState<string | null>(null);
  const [highlight, setHighlight] = useState(-1);
  const [anchor, setAnchor] = useState<HTMLInputElement | null>(null);
  const localRef = useRef<HTMLInputElement | null>(null);

  const selected = options.find((option) => option.id === value) ?? null;
  const text = query ?? selected?.label ?? "";
  const filtered =
    query === null || query.trim() === ""
      ? options
      : options.filter((option) => filter(option, query));

  const setInput = useCallback(
    (element: HTMLInputElement | null) => {
      localRef.current = element;
      setAnchor(element);
      if (typeof inputRef === "function") inputRef(element);
      else if (inputRef) inputRef.current = element;
    },
    [inputRef],
  );

  useEffect(() => {
    if (!open || highlight < 0) return;
    document
      .getElementById(`${listId}-opt-${highlight}`)
      ?.scrollIntoView?.({ block: "nearest" });
  }, [open, highlight, listId]);

  const openList = (preferSelected: boolean) => {
    setOpen(true);
    const selectedIndex = preferSelected
      ? filtered.findIndex((option) => option.id === value)
      : -1;
    setHighlight(selectedIndex >= 0 ? selectedIndex : firstEnabled(filtered));
  };

  const close = () => {
    setOpen(false);
    setHighlight(-1);
  };

  const select = (option: EntityOption) => {
    if (option.disabled) return;
    onChange(option.id, option);
    setQuery(null);
    close();
  };

  const commit = () => {
    if (query !== null) {
      const highlighted = open ? filtered[highlight] : undefined;
      if (query.trim() === "") {
        if (value !== null) onChange(null, null);
      } else if (
        highlighted &&
        !highlighted.disabled &&
        highlighted.id !== value
      ) {
        onChange(highlighted.id, highlighted);
      }
      setQuery(null);
    }
    close();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return;
    switch (event.key) {
      case "ArrowDown":
      case "ArrowUp": {
        event.preventDefault();
        event.stopPropagation();
        if (!open || filtered.length === 0) {
          openList(true);
          return;
        }
        const step = event.key === "ArrowDown" ? 1 : -1;
        const next = firstEnabled(filtered, highlight + step, step);
        if (next >= 0) setHighlight(next);
        return;
      }
      case "Enter": {
        if (!open) return;
        event.preventDefault();
        event.stopPropagation();
        const option = filtered[highlight];
        if (option) select(option);
        else if (emptyAction && filtered.length === 0 && query) {
          emptyAction.onSelect(query);
          setQuery(null);
          close();
        }
        return;
      }
      case "Escape": {
        if (!open) return;
        event.preventDefault();
        event.stopPropagation();
        setQuery(null);
        close();
        return;
      }
      default:
        return;
    }
  };

  const showList = open && !disabled;
  const activeId =
    showList && highlight >= 0 ? `${listId}-opt-${highlight}` : undefined;

  return (
    <Field
      id={id}
      label={label}
      required={required}
      help={help}
      error={error}
      hideLabel={hideLabel}
      className={[
        "field--picker",
        variant === "cell" ? "field--cell" : "",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {(control) => (
        <span
          className={`input input--picker${disabled ? " input--disabled" : ""}`}
          /*
           * The whole control is one trigger. The chevron and the padding around
           * it are not interactive in themselves, so a click there lands on this
           * wrapper; without this it landed on nothing and the field looked
           * broken. Handled on mousedown so focus never leaves the input, and
           * only for the parts that have no handler of their own.
           */
          onMouseDown={(event) => {
            // Only clicks that land on the control itself: its padding and the
            // decorative chevron, which lets them through. The text box, the
            // clear button and the open list all do their own work, and the
            // list is rendered inside this element.
            if (disabled) return;
            const target = event.target as HTMLElement;
            if (
              target !== event.currentTarget &&
              !target.closest(".input__chevron")
            )
              return;
            event.preventDefault();
            localRef.current?.focus();
            if (open) close();
            else openList(true);
          }}
        >
          <input
            {...control}
            {...rest}
            ref={setInput}
            className="input__control"
            type="text"
            role="combobox"
            aria-expanded={showList}
            aria-controls={listId}
            aria-haspopup="listbox"
            aria-autocomplete="list"
            aria-activedescendant={activeId}
            autoComplete="off"
            spellCheck={false}
            value={text}
            placeholder={placeholder}
            disabled={disabled}
            onChange={(event) => {
              const next = event.target.value;
              setQuery(next);
              setOpen(true);
              const matches =
                next.trim() === ""
                  ? options
                  : options.filter((option) => filter(option, next));
              setHighlight(firstEnabled(matches));
            }}
            onClick={() => (open ? close() : openList(true))}
            onKeyDown={onKeyDown}
            onBlur={commit}
          />
          {selected && !disabled ? (
            <button
              type="button"
              className="input__button"
              tabIndex={-1}
              aria-label={`Clear ${label}`}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                onChange(null, null);
                setQuery(null);
                close();
                localRef.current?.focus();
              }}
            >
              <Icon name="close" />
            </button>
          ) : null}
          <span className="input__chevron" aria-hidden="true">
            <Icon name={showList ? "chevron-up" : "chevron-down"} />
          </span>
          <Popover
            anchor={anchor}
            open={showList}
            className="picker__popover"
            minWidth={220}
          >
            {loading ? (
              <div className="picker__status" role="status">
                Loading…
              </div>
            ) : null}
            <ul
              id={listId}
              role="listbox"
              aria-label={label}
              className="picker__list"
            >
              {filtered.map((option, index) => (
                <li
                  key={option.id}
                  id={`${listId}-opt-${index}`}
                  role="option"
                  aria-selected={option.id === value}
                  aria-disabled={option.disabled || undefined}
                  className={[
                    "picker__option",
                    index === highlight ? "picker__option--highlighted" : "",
                    option.id === value ? "picker__option--selected" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  onMouseEnter={() => setHighlight(index)}
                  onClick={() => select(option)}
                >
                  <span className="picker__option-label">{option.label}</span>
                  {option.secondary ? (
                    <span className="picker__option-secondary">
                      {option.secondary}
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
            {!loading && filtered.length === 0 ? (
              <div className="picker__empty">
                <span>{emptyState ?? "No matches"}</span>
                {emptyAction ? (
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm"
                    tabIndex={-1}
                    onClick={() => {
                      emptyAction.onSelect(query ?? "");
                      setQuery(null);
                      close();
                    }}
                  >
                    {emptyAction.label}
                  </button>
                ) : null}
              </div>
            ) : null}
          </Popover>
        </span>
      )}
    </Field>
  );
}
