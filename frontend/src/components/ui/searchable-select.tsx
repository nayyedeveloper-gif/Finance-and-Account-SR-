"use client";

import * as React from "react";
import { Select as BaseSelect } from "@base-ui/react/select";
import { Check, ChevronDown, Search, X } from "lucide-react";

import { cn } from "@/lib/utils";
import { trField } from "@/lib/i18n/i18n-store";

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

export interface SearchableSelectOption {
  /** Unique value. Use "" for a placeholder / "all" option. */
  value: string;
  /** Visible label (string or node). */
  label: React.ReactNode;
  /** Optional extra text used only for matching the search query. */
  searchKeywords?: string;
  /** Disable this individual option. */
  disabled?: boolean;
}

interface SearchableSelectProps {
  value?: string;
  onChange?: (value: string) => void;
  options: SearchableSelectOption[];
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  className?: string;
  triggerClassName?: string;
  disabled?: boolean;
  /** Hide the search box when the option count is at or below this threshold. Default 0 = always searchable. */
  searchThreshold?: number;
  /** Fired as the user types, including when the query is cleared. */
  onQueryChange?: (query: string) => void;
  id?: string;
  name?: string;
}

/* ------------------------------------------------------------------ */
/*  Component                                                          */
/* ------------------------------------------------------------------ */

export const SearchableSelect = React.forwardRef<
  HTMLButtonElement,
  SearchableSelectProps
>(
  (
    {
      value,
      onChange,
      options,
      placeholder = trField("Select…"),
      searchPlaceholder = trField("Search…"),
      emptyText = trField("No results found."),
      className,
      triggerClassName,
      disabled,
      searchThreshold = 0,
      onQueryChange,
      id,
      name,
    },
    ref,
  ) => {
    const [query, setQuery] = React.useState("");
    const [open, setOpen] = React.useState(false);
    const searchRef = React.useRef<HTMLInputElement>(null);
    const queryRef = React.useRef("");
    queryRef.current = query;
    const searchKeyCleanup = React.useRef<(() => void) | null>(null);
    const listRef = React.useRef<HTMLDivElement>(null);
    const lastChangeRef = React.useRef<string | null>(null);
    const onQueryChangeRef = React.useRef(onQueryChange);
    onQueryChangeRef.current = onQueryChange;

    const updateQuery = React.useCallback((next: string) => {
      setQuery(next);
      onQueryChangeRef.current?.(next);
    }, []);

    // Keep the dedupe ref in sync so re-selecting a value works after the
    // parent resets `value` externally (form reset, editing another record).
    React.useEffect(() => {
      lastChangeRef.current = value ?? null;
    }, [value]);

    const handleSelect = React.useCallback((value: string) => {
      if (lastChangeRef.current !== value) {
        lastChangeRef.current = value;
        onChange?.(value);
      }
      setOpen(false);
      updateQuery("");
    }, [onChange, updateQuery]);

    const showSearch = options.length > searchThreshold;

    React.useEffect(() => {
      if (open && showSearch) {
        const id = window.requestAnimationFrame(() => searchRef.current?.focus());
        return () => window.cancelAnimationFrame(id);
      }
    }, [open, showSearch]);

    // Base UI's typeahead listens on the way down and swallows the key, so
    // the character never appears in this box. Take printable keys first and
    // write them into the search ourselves.
    React.useEffect(() => {
      if (!open || !showSearch) return;
      const onKeyDown = (event: KeyboardEvent) => {
        const input = searchRef.current;
        if (!input) return;
        if (event.isComposing || event.key === "Process" || event.key === "Unidentified") return;
        const target = event.target as HTMLElement | null;
        const popup = input.closest("[data-select-popup]");
        const insidePopup = !!(popup && target && popup.contains(target));
        if (!insidePopup && target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) {
          return;
        }
        if (event.key === "Escape" || event.key === "Tab" || event.key === "Enter" || event.key.startsWith("Arrow")) {
          return;
        }
        if (event.key === "Backspace") {
          event.preventDefault();
          event.stopPropagation();
          updateQuery(queryRef.current.slice(0, -1));
          input.focus();
          return;
        }
        if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
          event.preventDefault();
          event.stopPropagation();
          updateQuery(queryRef.current + event.key);
          input.focus();
        }
      };
      window.addEventListener("keydown", onKeyDown, true);
      return () => window.removeEventListener("keydown", onKeyDown, true);
    }, [open, showSearch, updateQuery]);

    // The select's own typeahead listens above this input and cancels the
    // key before React sees it, so a typed name never filters the list.
    const setSearchNode = React.useCallback((node: HTMLInputElement | null) => {
      searchKeyCleanup.current?.();
      searchKeyCleanup.current = null;
      searchRef.current = node;
      if (!node) return;
      const stop = (event: KeyboardEvent) => {
        event.stopPropagation();
      };
      node.addEventListener("keydown", stop, true);
      searchKeyCleanup.current = () => node.removeEventListener("keydown", stop, true);
    }, []);

    React.useLayoutEffect(() => {
      if (listRef.current) listRef.current.scrollTop = 0;
    }, [query]);

    const filtered = React.useMemo(() => {
      const q = query.trim().toLowerCase();
      if (!q) return options;
      return options.filter((opt) => {
        const label = typeof opt.label === "string" ? opt.label : "";
        const haystack = `${label} ${opt.searchKeywords ?? ""}`.toLowerCase();
        if (haystack.startsWith(q) || haystack.includes(q)) return true;
        // Match token starts (e.g. "Mag" → "မကွေး (Magway)", Burmese prefixes).
        const tokens = haystack.split(/[\s/()\[\].,_\-–—]+/).filter(Boolean);
        return tokens.some((token) => token.startsWith(q));
      });
    }, [options, query]);

    // Build items map for Select.Value to render labels
    const itemsMap = React.useMemo(() => {
      const map: Record<string, React.ReactNode> = {};
      for (const opt of options) {
        map[opt.value] = opt.label;
      }
      return map;
    }, [options]);

    const selectedOption = options.find((o) => o.value === value);

    return (
      <BaseSelect.Root
        // Base UI Select uses `null` for "no value" — coerce "" to null
        value={value === undefined || value === "" ? null : value}
        onValueChange={(v) => handleSelect(v ?? "")}
        open={open}
        onOpenChange={(nextOpen) => {
          setOpen(nextOpen);
          if (!nextOpen) updateQuery("");
        }}
        disabled={disabled}
        // `modal={false}` is critical when used inside a Base UI Dialog:
        // it tells the Select to share the Dialog's outside-click handling
        // instead of creating its own modal layer, preventing the Dialog
        // from closing when the user interacts with the Select.
        modal={false}
        items={itemsMap}
        name={name}
      >
        <BaseSelect.Trigger
          ref={ref}
          id={id}
          className={cn(
            "flex h-9 items-center justify-between rounded-md border border-input bg-card shadow-xs dark:bg-input/30 px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground transition-all focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 shadow-sm hover:shadow-md dark:shadow-black/40 dark:hover:shadow-black/50 [&>span]:line-clamp-1",
            // Default to w-full unless triggerClassName provides its own width
            !triggerClassName?.match(/\bw-(full|auto|px|\d|screen|max|min|fit)/) && "w-full",
            triggerClassName,
            className,
          )}
        >
          <span
            className={cn("truncate", !selectedOption && "text-muted-foreground")}
            title={
              selectedOption && typeof selectedOption.label === "string"
                ? selectedOption.label
                : undefined
            }
          >
            {selectedOption ? selectedOption.label : placeholder}
          </span>
          <BaseSelect.Icon render={<ChevronDown className="h-4 w-4 opacity-50" />} />
        </BaseSelect.Trigger>

        <BaseSelect.Portal>
        <BaseSelect.Positioner
          side="bottom"
          sideOffset={4}
          className="z-[200]"
          alignItemWithTrigger={false}
          collisionAvoidance={{ side: "shift", align: "shift", fallbackAxisSide: "none" }}
        >
          <BaseSelect.Popup
            data-select-popup=""
            className={cn(
              "max-h-96 min-w-[8rem] overflow-y-auto rounded-md border bg-popover text-popover-foreground shadow-md",
              "data-[starting-style]:opacity-0 data-[ending-style]:opacity-0 transition-opacity duration-100",
            )}
          >
            {/* Search box */}
            {showSearch && (
              <div className="flex items-center gap-2 border-b px-2 py-1.5 sticky top-0 bg-popover z-10">
                <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
                <input
                  ref={setSearchNode}
                  // Prevent the Select from handling keyboard navigation
                  // while typing in the search box.
                  onKeyDown={(e) => e.stopPropagation()}
                  value={query}
                  onChange={(e) => updateQuery(e.target.value)}
                  placeholder={searchPlaceholder}
                  className="h-7 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => updateQuery("")}
                    className="shrink-0 text-muted-foreground hover:text-foreground"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            )}

            <BaseSelect.List ref={listRef} className="p-1 max-h-[300px] overflow-y-auto">
              {filtered.length === 0 ? (
                <div className="py-6 text-center text-sm text-muted-foreground">
                  {emptyText}
                </div>
              ) : (
                filtered.map((opt) => (
                  <BaseSelect.Item
                    key={opt.value}
                    value={opt.value}
                    disabled={opt.disabled}
                    label={
                      typeof opt.label === "string" ? opt.label : undefined
                    }
                    className={cn(
                      "relative flex w-full cursor-default select-none items-center rounded-sm py-1.5 pl-8 pr-2 text-sm outline-none data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50",
                    )}
                  >
                    <span className="absolute left-2 flex h-3.5 w-3.5 items-center justify-center">
                      <BaseSelect.ItemIndicator>
                        <Check className="h-4 w-4" />
                      </BaseSelect.ItemIndicator>
                    </span>
                    <BaseSelect.ItemText>{opt.label}</BaseSelect.ItemText>
                    <div
                      className="absolute inset-0"
                      onClick={() => handleSelect(opt.value)}
                      onMouseDown={() => handleSelect(opt.value)}
                    />
                  </BaseSelect.Item>
                ))
              )}
            </BaseSelect.List>
          </BaseSelect.Popup>
        </BaseSelect.Positioner>
        </BaseSelect.Portal>
      </BaseSelect.Root>
    );
  },
);

SearchableSelect.displayName = "SearchableSelect";
