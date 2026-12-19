import { Menu } from "@base-ui/react/menu";
import { Check, Circle } from "lucide-react";
import type * as React from "react";
import { cn } from "@/lib/utils";

function DropdownMenu({ ...props }: React.ComponentProps<typeof Menu.Root>) {
  return <Menu.Root data-slot="dropdown-menu" {...props} />;
}

function DropdownMenuPortal({
  ...props
}: React.ComponentProps<typeof Menu.Portal>) {
  return <Menu.Portal data-slot="dropdown-menu-portal" {...props} />;
}

function DropdownMenuTrigger({
  ...props
}: React.ComponentProps<typeof Menu.Trigger>) {
  return <Menu.Trigger data-slot="dropdown-menu-trigger" {...props} />;
}

function DropdownMenuContent({
  className,
  sideOffset = 6,
  align = "end",
  ...props
}: React.ComponentProps<typeof Menu.Popup> & {
  sideOffset?: number;
  align?: "start" | "center" | "end";
}) {
  return (
    <Menu.Portal>
      <Menu.Positioner
        sideOffset={sideOffset}
        align={align}
        className="z-[var(--tone-z-popover)]"
      >
        <Menu.Popup
          data-slot="dropdown-menu-content"
          className={cn(
            "tone-glass-floating tone-focus min-w-40 overflow-hidden rounded-[var(--tone-radius-lg)] p-1 text-tone-ink shadow-[var(--tone-shadow-popover)] origin-[var(--transform-origin)]",
            "motion-safe:duration-[var(--tone-dur-micro)] motion-safe:ease-[var(--tone-ease-out)] motion-safe:data-closed:duration-100 motion-safe:data-closed:ease-[var(--tone-ease-exit)] motion-safe:data-open:animate-in motion-safe:data-closed:animate-out motion-safe:data-closed:fade-out-0 motion-safe:data-open:fade-in-0 motion-safe:data-closed:zoom-out-95 motion-safe:data-open:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=top]:slide-in-from-bottom-2",
            className,
          )}
          {...props}
        />
      </Menu.Positioner>
    </Menu.Portal>
  );
}

function DropdownMenuGroup({
  ...props
}: React.ComponentProps<typeof Menu.Group>) {
  return <Menu.Group data-slot="dropdown-menu-group" {...props} />;
}

function DropdownMenuItem({
  className,
  inset,
  ...props
}: React.ComponentProps<typeof Menu.Item> & {
  inset?: boolean;
}) {
  return (
    <Menu.Item
      data-slot="dropdown-menu-item"
      className={cn(
        "tone-menu-item tone-focus relative flex cursor-pointer select-none items-center gap-2 rounded-[var(--tone-radius-sm)] px-2.5 py-1.5 text-[length:var(--tone-text-sm)] font-normal text-tone-ink transition-colors duration-[var(--tone-dur-instant)] hover:bg-tone-hover focus:bg-tone-hover focus:text-tone-ink data-disabled:pointer-events-none data-disabled:opacity-50",
        inset && "ps-8",
        className,
      )}
      {...props}
    />
  );
}

function DropdownMenuCheckboxItem({
  className,
  children,
  checked,
  ...props
}: React.ComponentProps<typeof Menu.CheckboxItem>) {
  return (
    <Menu.CheckboxItem
      data-slot="dropdown-menu-checkbox-item"
      className={cn(
        "tone-menu-item tone-focus relative flex cursor-pointer select-none items-center rounded-[var(--tone-radius-sm)] py-1.5 ps-8 pe-2.5 text-[length:var(--tone-text-sm)] font-normal text-tone-ink transition-colors duration-[var(--tone-dur-instant)] hover:bg-tone-hover focus:bg-tone-hover data-disabled:pointer-events-none data-disabled:opacity-50",
        className,
      )}
      checked={checked}
      {...props}
    >
      <span className="absolute start-2.5 flex size-3.5 items-center justify-center">
        <Menu.CheckboxItemIndicator keepMounted>
          <Check className="size-3.5 text-tone-ink" />
        </Menu.CheckboxItemIndicator>
      </span>
      {children}
    </Menu.CheckboxItem>
  );
}

function DropdownMenuRadioItem({
  className,
  children,
  ...props
}: React.ComponentProps<typeof Menu.RadioItem>) {
  return (
    <Menu.RadioItem
      data-slot="dropdown-menu-radio-item"
      className={cn(
        "tone-menu-item tone-focus relative flex cursor-pointer select-none items-center rounded-[var(--tone-radius-sm)] py-1.5 ps-8 pe-2.5 text-[length:var(--tone-text-sm)] font-normal text-tone-ink transition-colors duration-[var(--tone-dur-instant)] hover:bg-tone-hover focus:bg-tone-hover data-disabled:pointer-events-none data-disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <span className="absolute start-2.5 flex size-3.5 items-center justify-center">
        <Menu.RadioItemIndicator keepMounted>
          <Circle className="size-2 fill-current text-tone-ink" />
        </Menu.RadioItemIndicator>
      </span>
      {children}
    </Menu.RadioItem>
  );
}

function DropdownMenuLabel({
  className,
  inset,
  ...props
}: React.ComponentProps<typeof Menu.GroupLabel> & {
  inset?: boolean;
}) {
  // Base UI 要求 GroupLabel 必须位于 Group 内（Radix 允许裸用），wrapper 内补齐
  return (
    <Menu.Group data-slot="dropdown-menu-label-group">
      <Menu.GroupLabel
        data-slot="dropdown-menu-label"
        className={cn(
          "px-2.5 py-1 text-[length:var(--tone-text-xs)] font-medium text-tone-ink-muted",
          inset && "ps-8",
          className,
        )}
        {...props}
      />
    </Menu.Group>
  );
}

function DropdownMenuSeparator({
  className,
  ...props
}: React.ComponentProps<typeof Menu.Separator>) {
  return (
    <Menu.Separator
      data-slot="dropdown-menu-separator"
      className={cn("-mx-1 my-1 h-px bg-tone-border", className)}
      {...props}
    />
  );
}

export {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
};
