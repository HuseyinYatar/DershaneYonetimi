import { initialsOf } from "@/lib/format";
import { cn } from "@/lib/utils";

// Initials on a tinted disc; the name is always written next to it, so it is decorative.
export function Avatar({
  firstName,
  lastName,
  className,
}: {
  firstName: string;
  lastName: string;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-tint text-[13px] font-medium tracking-[0.02em] text-brand-ink",
        className,
      )}
    >
      {initialsOf(firstName, lastName)}
    </span>
  );
}
