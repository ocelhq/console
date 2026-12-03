"use client";

import { type State, type TierSource, Variables } from "@ocelhq/variables-ui";
import { type ReactNode, useMemo, useState } from "react";
import { selectionQuery } from "@/lib/variables-selection";
import { consolePort } from "./port";

export function VariablesTable({
  projectId,
  sources,
  selection,
}: {
  projectId: string;
  sources: { tier: string; state: State | null; blocked?: ReactNode; absent?: string }[];
  selection: string[];
}) {
  const ported = useMemo<TierSource[]>(
    () => sources.map((source) => ({ ...source, port: consolePort(projectId, source.tier) })),
    [projectId, sources],
  );
  const [chosen, setChosen] = useState(selection);
  const all = useMemo(
    () => sources.filter((source) => source.absent === undefined).map((source) => source.tier),
    [sources],
  );

  return (
    <Variables
      sources={ported}
      selection={chosen}
      onSelection={(ids) => {
        setChosen(ids);
        const query = selectionQuery(ids, all).toString();
        window.history.replaceState(null, "", query ? `?${query}` : window.location.pathname);
      }}
    />
  );
}
