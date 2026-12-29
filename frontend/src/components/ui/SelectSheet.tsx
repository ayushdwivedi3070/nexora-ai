import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Search, X } from "lucide-react";

interface OptionItem {
  value: string;
  label: string;
  disabled: boolean;
}

interface ActiveSelectState {
  element: HTMLSelectElement;
  title: string;
  options: OptionItem[];
  value: string;
}

function resolveSelectTitle(el: HTMLSelectElement): string {
  const aria = el.getAttribute("aria-label")?.trim();
  if (aria) return aria;

  if (el.id) {
    const lbl = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
    const text = lbl?.textContent?.trim();
    if (text) return text;
  }

  const prevLabel = el.previousElementSibling;
  if (prevLabel && prevLabel.tagName === "LABEL") {
    const text = prevLabel.textContent?.trim();
    if (text) return text;
  }

  const parentLabel = el.closest("label");
  if (parentLabel) {
    const clone = parentLabel.cloneNode(true) as HTMLElement;
    clone.querySelectorAll("select, input, textarea").forEach((n) => n.remove());
    const text = clone.textContent?.trim();
    if (text) return text;
  }

  return "Select option";
}

function readOptions(el: HTMLSelectElement): OptionItem[] {
  return Array.from(el.options).map((opt) => ({
    value: opt.value,
    label: opt.textContent?.trim() || opt.label || opt.value,
    disabled: opt.disabled,
  }));
}

function setNativeSelectValue(el: HTMLSelectElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, "value")?.set;
  if (setter) {
    setter.call(el, value);
  } else {
    el.value = value;
  }
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

export function SelectSheetProvider({ children }: { children: React.ReactNode }) {
  const [active, setActive] = useState<ActiveSelectState | null>(null);
  const [query, setQuery] = useState("");
  const lastSelectRef = useRef<HTMLSelectElement | null>(null);

  const openForElement = (el: HTMLSelectElement) => {
    if (el.disabled || el.multiple || el.size > 1) return;
    if (el.dataset.nativeSelect === "true") return;
    const options = readOptions(el);
    if (options.length === 0) return;
    lastSelectRef.current = el;
    setQuery("");
    setActive({
      element: el,
      title: resolveSelectTitle(el),
      options,
      value: el.value,
    });
  };

  useEffect(() => {
    const onPointerDown = (e: Event) => {
      const target = e.target;
      if (!(target instanceof HTMLSelectElement)) return;
      if (target.disabled || target.multiple || target.size > 1) return;
      if (target.dataset.nativeSelect === "true") return;
      e.preventDefault();
      e.stopPropagation();
      target.blur();
      openForElement(target);
    };

    const onClick = (e: Event) => {
      const target = e.target;
      if (!(target instanceof HTMLSelectElement)) return;
      if (target.disabled || target.multiple || target.size > 1) return;
      if (target.dataset.nativeSelect === "true") return;
      e.preventDefault();
      e.stopPropagation();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target;
      if (!(target instanceof HTMLSelectElement)) return;
      if (target.disabled || target.multiple || target.size > 1) return;
      if (target.dataset.nativeSelect === "true") return;
      if (e.key === "Enter" || e.key === " " || e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        e.stopPropagation();
        openForElement(target);
      }
    };

    document.addEventListener("mousedown", onPointerDown, true);
    document.addEventListener("click", onClick, true);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("mousedown", onPointerDown, true);
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, []);

  useEffect(() => {
    if (!active) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setActive(null);
    };
    window.addEventListener("keydown", onEsc);
    return () => window.removeEventListener("keydown", onEsc);
  }, [active]);

  const filtered = useMemo(() => {
    if (!active) return [];
    const q = query.trim().toLowerCase();
    if (!q) return active.options;
    return active.options.filter((opt) => opt.label.toLowerCase().includes(q));
  }, [active, query]);

  const isOpen = Boolean(active);
  const showSearch = (active?.options.length ?? 0) >= 6;

  const handleChoose = (opt: OptionItem) => {
    if (opt.disabled || !active) return;
    const el = active.element;
    setActive(null);
    setQuery("");
    if (document.body.contains(el) && el.value !== opt.value) {
      setNativeSelectValue(el, opt.value);
    }
  };

  const closeSheet = () => {
    setActive(null);
    setQuery("");
  };

  return (
    <>
      {children}
      {typeof document !== "undefined" &&
        createPortal(
          <div
            className={`fixed inset-0 z-[120] flex flex-col justify-end sm:items-center sm:justify-center sm:p-4 ${
              isOpen ? "pointer-events-auto" : "pointer-events-none"
            }`}
            role="dialog"
            aria-modal={isOpen}
            aria-hidden={!isOpen}
            aria-label={active?.title || "Select option"}
          >
            {/* Solid translucent backdrop — zero mobile blur lag */}
            <div
              onClick={closeSheet}
              aria-hidden="true"
              className={`fixed inset-0 touch-none bg-black/55 transition-opacity duration-150 will-change-[opacity] ${
                isOpen ? "opacity-100" : "opacity-0"
              }`}
            />

            {/* Bottom Sheet on mobile (GPU translate3d), Centered clean picker on desktop */}
            <div
              className={`safe-bottom relative z-10 flex max-h-[75vh] w-full flex-col overflow-hidden rounded-t-2xl border-t border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] transition-[transform,opacity] duration-200 ease-out will-change-transform sm:max-w-md sm:rounded-2xl sm:border sm:shadow-xl ${
                isOpen
                  ? "translate-y-0 opacity-100 sm:scale-100"
                  : "translate-y-full opacity-0 sm:translate-y-0 sm:scale-95"
              }`}
            >
              {/* Mobile drag handle */}
              <div className="mx-auto mt-3 h-1 w-10 shrink-0 rounded-full bg-[var(--border-strong)] sm:hidden" />

              {/* Header */}
              <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-3.5">
                <div className="min-w-0">
                  <div className="font-mono-tech text-[10px] font-medium uppercase tracking-[0.14em] text-[var(--accent-primary)]">
                    Choose option
                  </div>
                  <h2 className="truncate text-sm font-semibold text-[var(--text-primary)]">
                    {active?.title || "Select option"}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={closeSheet}
                  aria-label="Close selector"
                  className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] active:scale-95"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Search box for long lists */}
              {showSearch && (
                <div className="shrink-0 border-b border-[var(--border-subtle)] px-4 py-2.5">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                    <input
                      type="text"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Search options..."
                      className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] py-2 pl-9 pr-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {/* Option List */}
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
                {filtered.length === 0 ? (
                  <p className="px-4 py-8 text-center text-xs text-[var(--text-muted)]">
                    No matching options.
                  </p>
                ) : (
                  <div className="space-y-1">
                    {filtered.map((opt) => {
                      const selected = active?.value === opt.value;
                      return (
                        <button
                          key={`${opt.value}-${opt.label}`}
                          type="button"
                          disabled={opt.disabled}
                          onClick={() => handleChoose(opt)}
                          className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-3.5 py-3 text-left text-sm transition-transform duration-100 active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-45 ${
                            selected
                              ? "bg-[var(--accent-soft)] font-semibold text-[var(--accent-primary)]"
                              : "text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]"
                          }`}
                        >
                          <span className="min-w-0 flex-1 break-words leading-snug">{opt.label}</span>
                          <span
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                              selected
                                ? "border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-fg)]"
                                : "border-[var(--border-strong)] bg-transparent"
                            }`}
                          >
                            {selected && <Check className="h-3 w-3" strokeWidth={3} />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
