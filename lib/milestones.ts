import type { Milestone } from "@/lib/types";

// "Label|progress|status; ..." from a record's frontmatter into milestone rows. Shared by the content
// loader and the Studio, so an entry saved in the Studio keeps its Current Progress rows.
export function parseMilestones(value: unknown): Milestone[] {
  if (typeof value !== "string") {
    return [];
  }

  return value
    .split(";")
    .map((entry) => {
      const [label, progress, status] = entry.split("|").map((part) => part.trim());

      return {
        label,
        progress: Math.max(0, Math.min(100, Number(progress) || 0)),
        status: status || "Observed"
      };
    })
    .filter((entry) => entry.label);
}
