"use no memo";

import { TrashIcon } from "@phosphor-icons/react";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { BoardProvider, type TierSource, useBoard, useBoardOf } from "../board";
import { StoreProvider } from "../context";
import { cn } from "../lib/classnames";
import { role } from "../lib/type";
import { plural } from "../model";
import { useSignals } from "../signals";
import { Confirm } from "./Confirm";
import { CopyPanel } from "./CopyPanel";
import { Drawer } from "./Drawer";
import { DropNotice } from "./DropNotice";
import { Table } from "./Table";
import { Button } from "./ui/button";

export function Variables({
  sources,
  selection,
  onSelection,
  readOnly = false,
}: {
  sources: readonly TierSource[];
  selection?: readonly string[];
  onSelection?: (ids: string[]) => void;
  readOnly?: boolean;
}) {
  const board = useBoardOf({ sources, selection, onSelection });
  return (
    <BoardProvider board={board}>
      <StoreProvider store={board.lead}>
        <div
          data-variables
          data-read-only={readOnly || undefined}
          className="flex min-w-0 flex-1 flex-col gap-4"
        >
          {board.live.map((column) => (
            <StoreProvider store={column.store} key={column.id}>
              <DropNotice />
            </StoreProvider>
          ))}
          <Table />
          {!readOnly && <BulkBoardBar />}
          {!readOnly && <SaveBoardBar />}
          <Notices />
          {board.live.map((column) => (
            <StoreProvider store={column.store} key={column.id}>
              <Drawer />
              <CopyPanel />
              <Confirm />
            </StoreProvider>
          ))}
        </div>
      </StoreProvider>
    </BoardProvider>
  );
}

function SaveBoardBar() {
  const board = useBoard()!;
  useSignals();
  const pending = board.live.reduce((sum, column) => sum + column.store.pending.value, 0);
  const busy = board.live.some((column) => column.store.saving.value);
  if (pending === 0) return null;
  return (
    <footer
      data-slot="bar"
      className="sticky bottom-0 z-20 flex flex-wrap items-center gap-3 border-t border-border bg-background px-6 py-3"
    >
      <span className={cn(role.body, "tabular-nums")}>{plural(pending, "unsaved change")}</span>
      <Button
        variant="default"
        size="sm"
        data-action="save"
        disabled={busy}
        onClick={() => void board.save()}
      >
        {busy ? "Saving…" : "Save"}
      </Button>
      <Button variant="ghost" size="sm" disabled={busy} onClick={board.discard}>
        Discard
      </Button>
    </footer>
  );
}

function Notices() {
  const board = useBoard()!;
  useSignals();
  const multi = board.live.length > 1;
  const busy = board.live.some((column) => column.store.saving.value);
  const said = board.live.flatMap((column) => {
    const outcome = column.store.outcome.value;
    return outcome ? [{ column, outcome }] : [];
  });
  const saving = useRef<string | number | null>(null);
  useEffect(() => {
    if (busy && saving.current === null) saving.current = toast.loading("Saving…");
  }, [busy]);
  useEffect(() => {
    for (const { column, outcome } of said) {
      const text = multi ? `${column.label}: ${outcome.text}` : outcome.text;
      const options = saving.current === null ? {} : { id: saving.current };
      if (outcome.tone === "error") toast.error(text, options);
      else toast.success(text, options);
      saving.current = null;
      column.store.outcome.value = null;
    }
    if (!busy && said.length === 0 && saving.current !== null) {
      toast.dismiss(saving.current);
      saving.current = null;
    }
  });
  return null;
}

function BulkBoardBar() {
  const board = useBoard()!;
  useSignals();
  const multi = board.live.length > 1;
  const per = board.live.map((column) => {
    const known = column.store.variants.value;
    const picked = [...column.store.selected.value]
      .map((key) => known.get(key))
      .filter((variant) => variant !== undefined);
    return {
      column,
      count: picked.length,
      removable: picked
        .filter((variant) => variant.set && !variant.reference && !variant.owner)
        .map((variant) => variant.at),
    };
  });
  const rows = Math.max(0, ...per.map((one) => one.count));
  if (rows === 0) return null;
  const busy = board.live.some((column) => column.store.saving.value);
  const reveals = board.live.some((column) => column.store.ability.value.reveal);
  return (
    <div
      role="toolbar"
      aria-label="selected rows"
      data-slot="bulk"
      className="sticky bottom-0 z-20 flex flex-wrap items-center gap-2 border-t border-border bg-background px-6 py-2.5"
    >
      <span className={cn(role.body, "tabular-nums")}>{rows} selected</span>
      <Button variant="ghost" size="xs" data-action="unselect" onClick={board.clearSelection}>
        Unselect all
      </Button>
      <span className="flex-1" />
      {reveals && (
        <>
          <Button
            variant="outline"
            size="xs"
            onClick={() => {
              for (const column of board.live) void column.store.revealSelected();
            }}
          >
            Reveal
          </Button>
          <Button
            variant="outline"
            size="xs"
            onClick={() => {
              for (const column of board.live) column.store.hideSelected();
            }}
          >
            Hide
          </Button>
        </>
      )}
      {per
        .filter((one) => one.column.store.ability.value.write)
        .map((one) => (
          <Button
            key={one.column.id}
            variant="destructive"
            size="xs"
            data-action="remove"
            disabled={one.removable.length === 0 || busy}
            onClick={() => one.column.store.askRemoval(one.removable)}
          >
            <TrashIcon />
            Remove {one.removable.length > 0 ? plural(one.removable.length, "value") : "values"}
            {multi && ` from ${one.column.label}`}
          </Button>
        ))}
    </div>
  );
}
