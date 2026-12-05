export function shortStation(name: string): string {
  let n = name.replace("Hauptbahnhof", "Hbf");
  if (n === "Frankfurt am Main Flughafen Fernbahnhof") return "Frankfurt Flughafen";
  n = n.replace("Frankfurt (Main) ", "Frankfurt ");
  for (const suffix of [" (Westf)", " (Breisgau)", " (Saale)", " (Oder)"]) n = n.replace(suffix, "");
  return n;
}

export const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .replace(/ø/g, "oe")
    .replace(/æ/g, "ae")
    .replace(/ł/g, "l")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

export const routeSlug = (from: string, to: string) =>
  `${slugify(shortStation(from))}-${slugify(shortStation(to))}`;
