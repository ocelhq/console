import type { HiddenKey, KeyLine, Listing } from "./model";

export interface SpreadLine {
  id: string;
  key: string;
  folder: string;
  lines: (KeyLine | undefined)[];
}

export interface SpreadGroup {
  folder: string;
  keys: number;
  unfilled: number;
  lines: SpreadLine[];
}

export interface Spread {
  flat: boolean;
  keys: SpreadLine[];
  groups: SpreadGroup[];
  credentials: SpreadLine[];
  hidden: HiddenKey[];
}

function byCodepoint(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function merge(lists: readonly (readonly KeyLine[])[]): SpreadLine[] {
  const byId = new Map<string, SpreadLine>();
  lists.forEach((lines, column) => {
    for (const line of lines) {
      const folder = line.variant.at.folder;
      const id = `${line.row.key} ${folder}`;
      const known = byId.get(id) ?? {
        id,
        key: line.row.key,
        folder,
        lines: lists.map(() => undefined),
      };
      known.lines[column] ??= line;
      byId.set(id, known);
    }
  });
  return [...byId.values()].sort(
    (a, b) => byCodepoint(a.key, b.key) || byCodepoint(a.folder, b.folder),
  );
}

export function spreadOf(listings: readonly Listing[]): Spread {
  const folders = [
    ...new Set(listings.flatMap((listing) => listing.groups.map((group) => group.folder))),
  ].sort(byCodepoint);
  const groups = folders.map((folder) => {
    const per = listings.map((listing) => listing.groups.find((group) => group.folder === folder));
    const lines = merge(per.map((group) => group?.lines ?? []));
    return {
      folder,
      keys: lines.length,
      unfilled: per.reduce((sum, group) => sum + (group?.unfilled ?? 0), 0),
      lines,
    };
  });
  const keys = merge(listings.map((listing) => listing.keys));
  const credentials = merge(listings.map((listing) => listing.credentials));
  const shown = new Set(
    [...keys, ...credentials, ...groups.flatMap((group) => group.lines)].map((line) => line.key),
  );
  const hidden: HiddenKey[] = [];
  for (const found of listings.flatMap((listing) => listing.hidden)) {
    if (shown.has(found.key)) continue;
    if (!hidden.some((known) => known.key === found.key)) hidden.push(found);
  }
  return {
    flat: listings.some((listing) => listing.flat),
    keys,
    groups,
    credentials,
    hidden,
  };
}

export function columnId(tier: string, environment: string): string {
  return environment === "" ? tier : `${tier}/${environment}`;
}

export function columnName(id: string): string {
  const at = id.indexOf("/");
  if (at >= 0) return id.slice(at + 1);
  return id.charAt(0).toUpperCase() + id.slice(1);
}

export function columnLabel(ids: readonly string[], tiers: number): string {
  if (ids.length === 1 && ids[0] !== undefined) return columnName(ids[0]);
  if (ids.length === tiers && ids.every((id) => !id.includes("/"))) return "All environments";
  return `${ids.length} environments`;
}
