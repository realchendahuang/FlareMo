import {
  type ComponentProps,
  createContext,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { cn } from "@/lib/utils";

type DropdownContextValue = {
  open: boolean;
  setOpen: (next: boolean) => void;
  closeAndFocusTrigger: () => void;
  triggerRef: RefObject<HTMLButtonElement | null>;
  menuRef: RefObject<HTMLDivElement | null>;
  menuId: string;
};

const DropdownContext = createContext<DropdownContextValue | null>(null);

function useDropdownContext() {
  const ctx = useContext(DropdownContext);
  if (!ctx) {
    throw new Error("DropdownMenu subcomponents must live inside DropdownMenu");
  }
  return ctx;
}

function DropdownMenu({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const menuId = useId();

  const closeAndFocusTrigger = useCallback(() => {
    setOpen(false);
    triggerRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeAndFocusTrigger();
      }
    };
    const onFocusIn = (event: FocusEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("focusin", onFocusIn);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("focusin", onFocusIn);
    };
  }, [open, closeAndFocusTrigger]);

  const value = useMemo(
    () => ({
      open,
      setOpen,
      closeAndFocusTrigger,
      triggerRef,
      menuRef,
      menuId,
    }),
    [open, closeAndFocusTrigger, menuId],
  );

  return (
    <DropdownContext.Provider value={value}>
      <div className="relative inline-flex h-full items-center" ref={rootRef}>
        {children}
      </div>
    </DropdownContext.Provider>
  );
}

function DropdownMenuTrigger({
  className,
  onClick,
  onKeyDown,
  ...props
}: ComponentProps<"button">) {
  const { open, setOpen, triggerRef, menuRef, menuId } = useDropdownContext();

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    onKeyDown?.(event);
    if (event.defaultPrevented) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      requestAnimationFrame(() => {
        const items = menuRef.current?.querySelectorAll<HTMLElement>(
          '[role="menuitem"]:not([disabled])',
        );
        if (!items?.length) return;
        const target =
          event.key === "ArrowUp" ? items[items.length - 1] : items[0];
        target?.focus();
      });
    }
  };

  return (
    <button
      aria-controls={open ? menuId : undefined}
      aria-expanded={open}
      aria-haspopup="menu"
      className={className}
      data-slot="dropdown-menu-trigger"
      ref={triggerRef}
      type="button"
      onClick={(event) => {
        onClick?.(event);
        if (!event.defaultPrevented) {
          setOpen(!open);
        }
      }}
      onKeyDown={handleKeyDown}
      {...props}
    />
  );
}

function DropdownMenuContent({
  className,
  align = "end",
  children,
  ...props
}: ComponentProps<"div"> & {
  align?: "start" | "end" | "center";
}) {
  const { open, menuRef, menuId } = useDropdownContext();

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLElement>(
        '[role="menuitem"]:not([disabled])',
      ) ?? [],
    );
    if (items.length === 0) return;
    const currentIndex = items.indexOf(document.activeElement as HTMLElement);
    if (event.key === "ArrowDown") {
      event.preventDefault();
      items[(currentIndex + 1) % items.length]?.focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      items[(currentIndex - 1 + items.length) % items.length]?.focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      items[0]?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      items[items.length - 1]?.focus();
    }
  };

  if (!open) return null;

  return (
    <div
      className={cn(
        "tone-glass-floating absolute top-[calc(100%+6px)] z-[var(--tone-z-popover)] min-w-36 overflow-hidden rounded-[var(--tone-radius-lg)] p-1 text-tone-ink outline-none",
        align === "end" && "end-0",
        align === "start" && "start-0",
        align === "center" && "start-1/2 -translate-x-1/2",
        className,
      )}
      data-slot="dropdown-menu-content"
      id={menuId}
      ref={menuRef}
      role="menu"
      onKeyDown={handleKeyDown}
      {...props}
    >
      {children}
    </div>
  );
}

function DropdownMenuItem({
  className,
  onClick,
  ...props
}: ComponentProps<"button">) {
  const { closeAndFocusTrigger } = useDropdownContext();
  return (
    <button
      className={cn(
        "tone-menu-item tone-focus relative flex w-full cursor-pointer items-center gap-2 rounded-[var(--tone-radius-sm)] px-2 py-1.5 text-start text-[length:var(--tone-text-sm)] text-tone-ink outline-none select-none hover:bg-tone-hover focus-visible:bg-tone-hover disabled:pointer-events-none disabled:opacity-50",
        className,
      )}
      data-slot="dropdown-menu-item"
      role="menuitem"
      type="button"
      onClick={(event) => {
        onClick?.(event);
        closeAndFocusTrigger();
      }}
      {...props}
    />
  );
}

export {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
};
