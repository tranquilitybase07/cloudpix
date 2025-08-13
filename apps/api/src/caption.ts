// Tiny heuristic captioner: craft 3-5 human-ish captions from Rekognition labels.
type Label = { Name?: string; Confidence?: number };

export function generateCaptions(labels: Label[]) {
  const names = (labels ?? [])
    .filter((l) => (l.Confidence ?? 0) >= 70)
    .map((l) => (l.Name || "").toLowerCase());

  const top = names.slice(0, 5);
  const primary = top[0] || "moment";
  const secondary = top[1] || "";
  const combo = [primary, secondary].filter(Boolean).join(" & ");

  const alts = [
    `Catching vibes with ${combo}.`,
    `Just me and this ${primary} kind of day.`,
    `Snapshots of ${combo} — mood secured.`,
    `A little ${primary} magic ✨`,
    `Today’s highlight: ${combo}.`,
  ];

  // de-dup & trim to 4
  return [...new Set(alts)].slice(0, 4);
}
