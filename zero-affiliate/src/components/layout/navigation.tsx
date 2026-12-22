"use client";
import { Ellipsis } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent, DialogTrigger } from "../ui/dialog";
import { NAV, isActive } from "./nav";

function CountDot({ n }: { n: number }) {
  if (!n) return null;
  return (
    <span className="ml-auto rounded-full bg-down px-1.5 text-[11px] font-semibold leading-[18px] text-black" aria-label={`미확인 ${n}건`}>
      {n > 99 ? "99+" : n}
    </span>
  );
}

export function Sidebar({ alerts }: { alerts: number }) {
  const path = usePathname();
  return (
    <aside className="sticky top-0 hidden h-dvh w-56 shrink-0 flex-col border-r px-3 py-5 lg:flex">
      <Link href="/" className="px-3 text-[15px] font-bold tracking-tight">
        ZERO AFFILIATE
      </Link>
      <nav aria-label="주 메뉴" className="mt-6 flex flex-col gap-0.5">
        {NAV.map(({ href, label, icon: Icon }) => {
          const on = isActive(path, href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={on ? "page" : undefined}
              className={cn(
                "flex h-10 items-center gap-3 rounded-md px-3 text-sm",
                on ? "bg-raised font-semibold text-foreground" : "text-muted hover:bg-card hover:text-foreground",
              )}
            >
              <Icon className="size-4" aria-hidden />
              {label}
              {href === "/alerts" && <CountDot n={alerts} />}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}

export function BottomNav({ alerts }: { alerts: number }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const main = NAV.slice(0, 4);
  const more = NAV.slice(4);
  const moreActive = more.some((n) => isActive(path, n.href));
  const item = "flex h-14 flex-1 flex-col items-center justify-center gap-1 text-[11px]";
  return (
    <nav aria-label="하단 메뉴" className="fixed inset-x-0 bottom-0 z-40 flex border-t bg-black pb-[env(safe-area-inset-bottom)] lg:hidden">
      {main.map(({ href, label, short, icon: Icon }) => {
        const on = isActive(path, href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={on ? "page" : undefined}
            className={cn(item, on ? "font-semibold text-foreground" : "text-dim")}
          >
            <Icon className="size-5" aria-hidden />
            {short ?? label}
          </Link>
        );
      })}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger className={cn(item, "relative", moreActive ? "font-semibold text-foreground" : "text-dim")}>
          <Ellipsis className="size-5" aria-hidden />
          더보기
          {alerts > 0 && (
            <span className="absolute right-[calc(50%-14px)] top-2 size-2 rounded-full bg-down" aria-label="미확인 알림 있음" />
          )}
        </DialogTrigger>
        <DialogContent title="전체 메뉴">
          <div className="flex flex-col">
            {more.map(({ href, label, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                onClick={() => setOpen(false)}
                className="flex h-12 items-center gap-3 rounded-md px-2 text-[15px] hover:bg-raised"
              >
                <Icon className="size-5 text-muted" aria-hidden />
                {label}
                {href === "/alerts" && <CountDot n={alerts} />}
              </Link>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </nav>
  );
}
