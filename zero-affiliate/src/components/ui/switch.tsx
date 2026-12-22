"use client";
import { Switch as S } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Switch({ className, ...props }: ComponentProps<typeof S.Root>) {
  return (
    <S.Root
      className={cn(
        "inline-flex h-6 w-11 shrink-0 items-center rounded-full border border-input bg-raised p-0.5 data-[state=checked]:border-up data-[state=checked]:bg-up disabled:opacity-45",
        className,
      )}
      {...props}
    >
      <S.Thumb className="block size-4.5 rounded-full bg-white transition-transform data-[state=checked]:translate-x-5" />
    </S.Root>
  );
}
