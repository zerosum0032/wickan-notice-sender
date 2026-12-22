import { Download } from "lucide-react";
import { buttonVariants } from "./ui/button";

export function ExportLinks({ query }: { query: string }) {
  return (
    <div className="flex gap-2">
      {(["xlsx", "csv"] as const).map((f) => (
        <a key={f} href={`/api/export?${query}&format=${f}`} download className={buttonVariants({ variant: "outline", size: "sm" })}>
          <Download aria-hidden />
          {f === "xlsx" ? "엑셀" : "CSV"}
        </a>
      ))}
    </div>
  );
}
