"use client";

import { Input as InputPrimitive } from "@base-ui/react/input";
import { cn } from "@/lib/utils";
import type { ComponentProps } from "react";

export type InputProps = Omit<
  ComponentProps<typeof InputPrimitive>,
  "className"
> & {
  /** Optional CSS class names */
  className?: string;
};

/** Same surface as `FieldControl` so the two are visually interchangeable. */
const INPUT_CLASS =
  "flex h-9 w-full min-w-0 rounded-xl border border-border bg-card px-3 text-base text-foreground shadow-xs outline-none state-transition file:border-0 file:bg-transparent file:font-medium file:text-sm placeholder:text-muted-foreground/55 hover:border-foreground/20 focus-visible:border-primary/50 focus-visible:ring-[3px] focus-visible:ring-primary/15 disabled:cursor-not-allowed disabled:border-border disabled:bg-muted disabled:text-muted-foreground disabled:placeholder:text-muted-foreground/70 aria-invalid:border-destructive aria-invalid:ring-destructive/20 md:text-sm dark:aria-invalid:ring-destructive/40";

/**
 * SmoothUI Input — Base UI primitive (no Radix twin; Radix has no Input).
 * Works standalone and automatically inside `Field` (label, description, error).
 */
const Input = ({ className, type = "text", ...props }: InputProps) => (
  <InputPrimitive
    className={cn(INPUT_CLASS, className)}
    data-slot="input"
    type={type}
    {...props}
  />
);

export default Input;
