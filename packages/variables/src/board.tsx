"use no memo";

import { createContext, type ReactNode, useContext, useMemo, useRef, useState } from "react";
import { type Coordinate, coordinateKey, environmentsOf, type State } from "./model";
import type { VariablesPort } from "./port";
import { columnId, columnName, type SpreadLine } from "./spread";
import { createStore, type VariablesStore } from "./store";

export interface TierSource {
  tier: string;
  state: State | null;
  port?: VariablesPort;
  blocked?: ReactNode;
  absent?: string;
}

export interface Column {
  id: string;
  tier: string;
  environment: string;
  label: string;
  store: VariablesStore | null;
  blocked?: ReactNode;
}

export type LiveColumn = Column & { store: VariablesStore };

export interface EnvironmentOption {
  id: string;
  name: string;
  orphaned: boolean;
}

export interface TierOption {
  id: string;
  name: string;
  environments: EnvironmentOption[];
  absent?: string;
}

export interface Board {
  options: TierOption[];
  columns: Column[];
  live: LiveColumn[];
  lead: VariablesStore;
  selection: string[];
  select(ids: readonly string[]): void;
  setSearch(text: string): void;
  showUnfilled(on: boolean): void;
  toggleGroup(folder: string): void;
  revealGroup(folder: string): void;
  override(tier: string, at: Coordinate): void;
  toggleRow(line: SpreadLine, on: boolean): void;
  selectAll(on: boolean): void;
  clearSelection(): void;
  revealAll(): void;
  hideAll(): void;
  save(): Promise<void>;
  discard(): void;
}

const BoardContext = createContext<Board | null>(null);

export function BoardProvider({ board, children }: { board: Board; children: ReactNode }) {
  return <BoardContext.Provider value={board}>{children}</BoardContext.Provider>;
}

export function useBoard(): Board | null {
  return useContext(BoardContext);
}

function optionsOf(sources: readonly TierSource[]): TierOption[] {
  return sources.map((source) => ({
    id: source.tier,
    name: columnName(source.tier),
    ...(source.absent !== undefined && { absent: source.absent }),
    environments: (source.state ? environmentsOf(source.state) : []).map((found) => ({
      id: columnId(source.tier, found.name),
      name: found.name,
      orphaned: found.orphaned,
    })),
  }));
}

function normalised(ids: readonly string[], options: readonly TierOption[]): string[] {
  const known = new Map<string, string>();
  const present = options.filter((option) => option.absent === undefined);
  for (const option of present) {
    known.set(option.id, option.id);
    for (const found of option.environments) known.set(found.id, option.id);
  }
  const wanted = new Set(ids.filter((id) => known.has(id)));
  for (const id of [...wanted]) wanted.add(known.get(id)!);
  const ordered = present.flatMap((option) => [
    option.id,
    ...option.environments.map((found) => found.id),
  ]);
  const out = ordered.filter((id) => wanted.has(id));
  return out.length > 0 ? out : present.map((option) => option.id);
}

export function useBoardOf({
  sources,
  selection,
  onSelection,
  seed,
}: {
  sources: readonly TierSource[];
  selection?: readonly string[] | undefined;
  onSelection?: ((ids: string[]) => void) | undefined;
  seed?: VariablesStore | undefined;
}): Board {
  const cache = useRef(new Map<string, VariablesStore>());
  const [own, setOwn] = useState<readonly string[]>(selection ?? []);
  const options = useMemo(() => optionsOf(sources), [sources]);
  const chosen = normalised(onSelection ? (selection ?? []) : own, options);

  const storesOf = (tier: string) =>
    [...cache.current.entries()]
      .filter(([id]) => id === tier || id.startsWith(`${tier}/`))
      .map(([, store]) => store);

  const storeFor = (source: TierSource, environment: string): VariablesStore | null => {
    if (source.state === null) return null;
    const id = columnId(source.tier, environment);
    const known = cache.current.get(id);
    if (known) return known;
    const lead = cache.current.values().next().value;
    const fresh: VariablesStore =
      environment === "" && seed && seed.state.value?.tier === source.tier
        ? seed
        : createStore(
            source.port,
            {
              written: () => {
                for (const sibling of storesOf(source.tier)) {
                  if (sibling !== fresh) void sibling.refresh(false);
                }
              },
            },
            {
              state: source.state,
              environment,
              ...(lead && {
                search: lead.search.value,
                unfilledOnly: lead.unfilledOnly.value,
                expanded: lead.expanded.value,
              }),
            },
          );
    cache.current.set(id, fresh);
    return fresh;
  };

  const columns: Column[] = chosen.map((id) => {
    const slash = id.indexOf("/");
    const tier = slash >= 0 ? id.slice(0, slash) : id;
    const environment = slash >= 0 ? id.slice(slash + 1) : "";
    const source = sources.find((candidate) => candidate.tier === tier)!;
    return {
      id,
      tier,
      environment,
      label: columnName(id),
      store: storeFor(source, environment),
      ...(source.blocked !== undefined && { blocked: source.blocked }),
    };
  });
  const live = columns.filter((column): column is LiveColumn => column.store !== null);
  const lead = live[0]?.store ?? seed ?? createStore();
  const stores = live.map((column) => column.store);

  const select = (ids: readonly string[]) => {
    const next = normalised(ids, options);
    if (onSelection) onSelection(next);
    else setOwn(next);
  };

  return {
    options,
    columns,
    live,
    lead,
    selection: chosen,
    select,
    setSearch: (text) => {
      for (const store of stores) store.setSearch(text);
    },
    showUnfilled: (on) => {
      for (const store of stores) store.showUnfilled(on);
    },
    toggleGroup: (folder) => {
      const open = !lead.expanded.value.has(folder);
      for (const store of stores) {
        if (store.expanded.value.has(folder) !== open) store.toggleGroup(folder);
      }
    },
    revealGroup: (folder) => {
      for (const store of stores) store.revealGroup(folder);
    },
    override: (tier, at) => {
      const source = sources.find((candidate) => candidate.tier === tier);
      if (!source) return;
      const id = columnId(tier, at.environment);
      if (!chosen.includes(id)) select([...chosen, id]);
      storeFor(source, at.environment)?.setFor(at);
    },
    toggleRow: (line, on) => {
      line.lines.forEach((found, index) => {
        const store = live[index]?.store;
        if (!found || !store) return;
        const picked = store.selected.value.has(coordinateKey(found.variant.at));
        if (picked !== on) store.toggleSelected(found.variant.at);
      });
    },
    selectAll: (on) => {
      for (const store of stores) store.selectVisible(on);
    },
    clearSelection: () => {
      for (const store of stores) store.clearSelection();
    },
    revealAll: () => {
      for (const store of stores) {
        if (!store.shown.value) store.toggleRevealVisible();
      }
    },
    hideAll: () => {
      for (const store of stores) {
        if (store.shown.value) store.toggleRevealVisible();
      }
    },
    save: async () => {
      await Promise.all(
        stores.filter((store) => store.pending.value > 0).map((store) => store.save()),
      );
    },
    discard: () => {
      for (const store of stores) store.discard();
    },
  };
}
