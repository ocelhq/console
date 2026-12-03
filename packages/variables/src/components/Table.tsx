"use no memo";

import { Menu as MenuPrimitive } from "@base-ui/react/menu";
import {
  ArrowBendLeftUpIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowSquareOutIcon,
  CaretDownIcon,
  CaretRightIcon,
  CaretUpDownIcon,
  CheckIcon,
  CircleDashedIcon,
  ClockCounterClockwiseIcon,
  CloudSlashIcon,
  CopyIcon,
  DotsThreeIcon,
  DownloadIcon,
  EyeIcon,
  EyeSlashIcon,
  FolderIcon,
  type Icon,
  KeyIcon,
  LightningIcon,
  LockKeyIcon,
  MagnifyingGlassIcon,
  MinusIcon,
  QuestionIcon,
  StackIcon,
  TextTIcon,
  UploadSimpleIcon,
  WarningIcon,
  XIcon,
} from "@phosphor-icons/react";
import {
  createContext,
  type DragEvent,
  Fragment,
  type ReactElement,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  type Board,
  BoardProvider,
  type Column,
  type TierSource,
  useBoard,
  useBoardOf,
} from "../board";
import { StoreProvider, useStore } from "../context";
import { cn } from "../lib/classnames";
import { glyph, role } from "../lib/type";
import {
  awaitingDeployOf,
  awaitingLine,
  baselineOf,
  type Class,
  coordinateKey,
  editable,
  folderName,
  type HiddenKey,
  isDirty,
  type KeyLine,
  type Listing,
  locked,
  type MatrixRow,
  names,
  type Owner,
  plural,
  type Reference,
  redeployCommand,
  referenceLine,
  revealable,
  type UndeclaredKey,
  undeclaredOf,
  type Variant,
} from "../model";
import { useSignals, useValue } from "../signals";
import {
  columnId,
  columnLabel,
  columnName,
  type Spread,
  type SpreadGroup,
  type SpreadLine,
  spreadOf,
} from "../spread";
import type { VariablesStore } from "../store";
import { Chip, ChipButton } from "./Chip";
import { Fault } from "./Fault";
import { Box, OptionalGroupList } from "./OptionalGroups";
import { Button } from "./ui/button";
import { Checkbox } from "./ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "./ui/dropdown-menu";
import { Input } from "./ui/input";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "./ui/tooltip";

function hasFile(event: DragEvent): boolean {
  const types = event.dataTransfer?.types ?? [];
  return [...types].some((type) => type === "Files" || type === "text/plain");
}

function dropInto(store: VariablesStore, event: DragEvent, into: string): void {
  const { applyDrop, importFile } = store;
  if (!hasFile(event)) return;
  event.preventDefault();
  event.stopPropagation();
  const file = event.dataTransfer?.files[0];
  if (file) {
    importFile(file, into);
    return;
  }
  applyDrop("the dropped text", event.dataTransfer?.getData("text/plain") ?? "", into);
}

function aimAt(store: VariablesStore, event: DragEvent, into: string): void {
  const { dragTarget } = store;
  if (!hasFile(event)) return;
  event.preventDefault();
  event.stopPropagation();
  event.dataTransfer!.dropEffect = "copy";
  dragTarget.value = into;
}

const label = cn(role.label, "text-muted-foreground");
const datum = role.key;
const pathName = role.path;
const note = cn(role.meta, "text-muted-foreground");
const prose = cn(role.body, "text-body");
const rule = "border-r border-border";
const rowHeight = "h-10";
const cellKey = cn("py-0 pr-3 text-left align-middle font-normal", rule);
const cellValue = cn("p-0 align-middle last:border-r-0", rule);
const pinned =
  "sticky left-0 z-[1] border-r-0 bg-card shadow-[inset_-1px_0_0_var(--color-border)] transition-shadow group-hover/row:bg-[color-mix(in_oklab,var(--color-muted)_40%,var(--color-card))] group-data-[scrolled]/scroll:shadow-[inset_-1px_0_0_var(--color-border),10px_0_14px_-8px_color-mix(in_oklab,var(--color-foreground)_35%,transparent)]";
const indent = ["pl-4", "pl-11", "pl-18"] as const;
const gutter = "flex w-4 shrink-0 items-center justify-center";
const maskText = "********";
const noteIndent = ["pl-[4.125rem]", "pl-[5.875rem]", "pl-[7.625rem]"] as const;

const classMarks = {
  plain: { Icon: TextTIcon, tint: "text-dim" },
  sensitive: { Icon: KeyIcon, tint: "text-muted-foreground" },
  secret: { Icon: LockKeyIcon, tint: "text-foreground" },
} as const;

const unclassifiedMark = {
  Icon: QuestionIcon,
  tint: "text-dim",
  says: "not declared by the latest deploy, so its class is unknown and its value stays hidden",
} as const;

function ClassMark({ of, unclassified = false }: { of: Class; unclassified?: boolean }) {
  const { Icon, tint } = unclassified ? unclassifiedMark : classMarks[of];
  const says = unclassified ? unclassifiedMark.says : of;
  return (
    <Tooltip>
      <TooltipTrigger
        render={<span data-slot="class-mark" className="inline-flex shrink-0 items-center" />}
      >
        <Icon className={cn(glyph.inline, tint)} />
        <span className="sr-only">{says}</span>
      </TooltipTrigger>
      <TooltipContent>{says}</TooltipContent>
    </Tooltip>
  );
}

function Tip({ label, children }: { label: ReactNode; children: ReactElement }) {
  if (label === undefined || label === null || label === "") return children;
  return (
    <Tooltip>
      <TooltipTrigger render={children} />
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

function Legend({
  Icon,
  tint,
  weight,
  children,
  title,
}: {
  Icon: Icon;
  tint: string;
  weight?: "fill";
  children: ReactNode;
  title?: string;
}) {
  return (
    <span className="inline-flex items-center gap-1.5 tabular-nums" title={title}>
      <Icon aria-hidden weight={weight} className={cn(glyph.inline, tint)} />
      {children}
    </span>
  );
}

function legendOf(spread: Spread): { counts: Record<Class, number>; unclassified: number } {
  const rows = new Map<string, MatrixRow>();
  const lines = [
    ...spread.keys,
    ...spread.credentials,
    ...spread.groups.flatMap((group) => group.lines),
  ];
  for (const line of lines) {
    const head = line.lines.find((found) => found !== undefined);
    if (head && !rows.has(head.row.key)) rows.set(head.row.key, head.row);
  }
  const counts: Record<Class, number> = { plain: 0, sensitive: 0, secret: 0 };
  let unclassified = 0;
  for (const row of rows.values()) {
    if (row.unclassified) unclassified += 1;
    else counts[row.class] += 1;
  }
  return { counts, unclassified };
}

const Shape = createContext<{ span: number; multi: boolean }>({ span: 2, multi: false });

const emptyListing: Listing = { flat: false, groups: [], keys: [], credentials: [], hidden: [] };

function useTable(): Board {
  return useBoard()!;
}

export function Table() {
  const seed = useStore();
  const given = useBoard();
  const current = useValue(seed.state);
  const sources = useMemo<TierSource[]>(
    () => (current ? [{ tier: current.tier, state: current }] : []),
    [current],
  );
  const implicit = useBoardOf({ sources, seed });
  const board = given ?? implicit;
  if (board.columns.length === 0) return null;
  return (
    <BoardProvider board={board}>
      <StoreProvider store={board.lead}>
        <Sheet />
      </StoreProvider>
    </BoardProvider>
  );
}

function Sheet() {
  const board = useTable();
  const lead = board.lead;
  const [scrolled, setScrolled] = useState(false);
  const current = useValue(lead.state)!;
  const target = useValue(lead.dragTarget);
  const open = useValue(lead.expanded);
  const shownRows = useValue(lead.visible);
  const picked = useValue(lead.selected);
  const unfilledLens = useValue(lead.unfilledOnly);
  const spread = spreadOf(
    board.columns.map((column) => column.store?.listing.value ?? emptyListing),
  );
  const total = spread.keys.length + spread.groups.reduce((sum, group) => sum + group.keys, 0);
  const count = board.columns.length;
  const multi = count > 1;
  const tiers = board.live.filter((column) => column.environment === "");
  return (
    <Shape.Provider value={{ span: 1 + count, multi }}>
      <TooltipProvider delay={400}>
        <div className="flex min-w-0 flex-col">
          <Toolbar />
          {/* biome-ignore lint/a11y/noStaticElementInteractions: the card is a drop target; every action in it is a button */}
          <section
            data-slot="card"
            className="relative border border-border bg-card"
            onDragOver={(event) => aimAt(lead, event, "")}
            onDragLeave={(event) => {
              if (
                event.currentTarget instanceof Element &&
                event.relatedTarget instanceof Node &&
                event.currentTarget.contains(event.relatedTarget)
              ) {
                return;
              }
              lead.dragTarget.value = null;
            }}
            onDrop={(event) => dropInto(lead, event, "")}
          >
            {board.columns
              .filter((column) => column.store === null && column.blocked !== undefined)
              .map((column) => (
                <div key={column.id} data-slot="blocked-tier" className="border-b border-border">
                  {column.blocked}
                </div>
              ))}
            {tiers.map((column) => (
              <StoreProvider store={column.store} key={column.id}>
                <TierNotes />
              </StoreProvider>
            ))}
            <div
              className="group/scroll overflow-x-auto"
              data-scrolled={scrolled || undefined}
              onScroll={(event) => setScrolled(event.currentTarget.scrollLeft > 0)}
            >
              <table
                className={cn(
                  "w-full table-fixed border-collapse text-sm [&>tbody:last-of-type>tr:last-child]:border-b-0",
                  !multi && "min-w-2xl",
                )}
                style={multi ? { minWidth: `${18 + count * 22}rem` } : undefined}
              >
                <colgroup>
                  <col className={multi ? "w-48 sm:w-72" : "w-[36%]"} />
                  {board.columns.map((column) => (
                    <col key={column.id} />
                  ))}
                </colgroup>
                <thead>
                  <tr className="h-9 border-b border-border">
                    <th scope="col" className={cn(cellKey, indent[0], label, multi && pinned)}>
                      <div className="flex h-9 items-center gap-2.5">
                        <span className={gutter}>
                          <Checkbox
                            aria-label="select every row"
                            checked={shownRows.length > 0 && picked.size === shownRows.length}
                            disabled={shownRows.length === 0}
                            onCheckedChange={(on) => board.selectAll(on)}
                          />
                        </span>
                        <span className="leading-none">Name</span>
                      </div>
                    </th>
                    {board.columns.map((column) => (
                      <th
                        scope="col"
                        key={column.id}
                        data-column={column.id}
                        className={cn(cellValue, "px-3 text-left", label)}
                      >
                        <span className="flex h-9 min-w-0 items-center gap-2 leading-none">
                          <span className="truncate">{column.label}</span>
                          {column.environment !== "" && (
                            <span className={cn(note, "truncate normal-case tracking-normal")}>
                              overrides {columnName(column.tier)}
                            </span>
                          )}
                          {column.store === null && (
                            <span className={cn(note, "normal-case tracking-normal")}>
                              unavailable
                            </span>
                          )}
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                {spread.groups.map((group) => (
                  <FolderGroup group={group} open={open.has(group.folder)} key={group.folder} />
                ))}
                <tbody>
                  {spread.keys.map((line) => (
                    <KeyRow line={line} flat={spread.flat} depth={0} key={line.id} />
                  ))}
                </tbody>
                {spread.credentials.length > 0 && <CredentialSection lines={spread.credentials} />}
                {tiers.map((column) => (
                  <StoreProvider store={column.store} key={column.id}>
                    <UndeclaredSection label={multi ? column.label : undefined} />
                  </StoreProvider>
                ))}
              </table>
            </div>
            {spread.hidden.length > 0 && <HiddenByGroups hidden={spread.hidden} />}
            {total === 0 && spread.hidden.length === 0 && <Empty />}
            {total > 0 && <Footer spread={spread} />}
            {target !== null && (
              <div
                data-slot="dropzone"
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-1 border border-electric bg-background text-center"
              >
                <DownloadIcon className={cn(glyph.figure, "text-electric")} />
                <p className={cn(role.body, "text-foreground")}>
                  Drop to fill {multi ? `${columnName(current.tier)} ` : ""}
                  {folderName(target)} values
                </p>
                <p className={cn(prose, "max-w-md")}>
                  Fills as drafts; nothing is written until you save
                </p>
              </div>
            )}
            {current.recovery && total === 0 && unfilledLens && (
              <p className={cn(prose, "px-4 py-6")}>
                Every cell the deploy needs is filled. Save and resume below.
              </p>
            )}
          </section>
        </div>
      </TooltipProvider>
    </Shape.Provider>
  );
}

function TierNotes() {
  const { multi } = useContext(Shape);
  const { state } = useStore();
  const current = useValue(state)!;
  return (
    <>
      {current.envSource && current.envSource.id !== "builtin" && (
        <div
          data-slot="env-source"
          className={cn(
            note,
            "flex min-w-0 flex-wrap items-center gap-1 border-b border-border px-4 py-2.5",
          )}
        >
          <span>{multi ? columnName(current.tier) : current.tier} reads from</span>
          <Provenance label={current.envSource.id} url={current.envSource.urls?.[""]} />
        </div>
      )}
      <AwaitingDeploy />
    </>
  );
}

function OpenIn({ owner, url }: { owner: string; url: string }) {
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      data-action="open-in-env-source"
      className={cn(
        role.meta,
        "inline-flex min-w-0 items-center gap-1 text-foreground underline decoration-electric underline-offset-4 outline-none focus-visible:ring-1 focus-visible:ring-ring",
      )}
    >
      <span className="truncate">Open in {owner}</span>
      <ArrowSquareOutIcon className={cn(glyph.inline, "shrink-0")} />
    </a>
  );
}

function Provenance({ label, url }: { label: string; url?: string | undefined }) {
  if (!url) {
    return (
      <span data-slot="provenance" title={label} className={cn(note, "block truncate")}>
        {label}
      </span>
    );
  }
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      data-slot="provenance"
      title={`Open in ${label}`}
      className={cn(
        note,
        "flex min-w-0 items-center gap-1 underline decoration-electric underline-offset-4 outline-none hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring",
      )}
    >
      <span className="truncate">{label}</span>
      <ArrowSquareOutIcon className={cn(glyph.inline, "shrink-0")} />
    </a>
  );
}

function SectionHead({ title, children }: { title: string; children?: ReactNode }) {
  const { span } = useContext(Shape);
  return (
    <tr className="border-b border-border">
      <th
        scope="rowgroup"
        colSpan={span}
        className={cn("py-2.5 pr-4 text-left font-normal", indent[0])}
      >
        <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <span className={pathName}>{title}</span>
          {children}
        </span>
      </th>
    </tr>
  );
}

function CredentialSection({ lines }: { lines: SpreadLine[] }) {
  const { state } = useStore();
  const current = useValue(state)!;
  return (
    <tbody data-slot="env-source-credentials">
      <SectionHead title="Env source credentials">
        <span className={cn(note, "min-w-0")}>
          Stored in Ocel.{current.envSource && ` Used only to sign in to ${current.envSource.id}.`}
        </span>
      </SectionHead>
      {lines.map((line) => (
        <KeyRow line={line} flat={false} depth={1} key={line.id} />
      ))}
    </tbody>
  );
}

function UndeclaredSection({ label: tier }: { label?: string | undefined }) {
  const { state } = useStore();
  const current = useValue(state)!;
  const undeclared = undeclaredOf(current);
  if (undeclared.length === 0) return null;
  const one = undeclared.length === 1;
  return (
    <tbody data-slot="undeclared">
      <SectionHead title={tier ? `Undeclared in ${tier}` : "Undeclared"}>
        <span className={cn(note, "min-w-0")}>
          {one
            ? "an env source has a key"
            : `an env source has ${plural(undeclared.length, "key")}`}{" "}
          nothing this project declares reads: declare {one ? "it" : "them"}, or remove{" "}
          {one ? "it" : "them"} from the env source
        </span>
      </SectionHead>
      {undeclared.map((found) => (
        <UndeclaredRow found={found} key={`${found.key} ${found.folder}`} />
      ))}
    </tbody>
  );
}

function UndeclaredRow({ found }: { found: UndeclaredKey }) {
  const { span } = useContext(Shape);
  return (
    <tr data-slot="undeclared-row" className={cn(rowHeight, "border-b border-border")}>
      <th scope="row" className={cn(cellKey, indent[1])}>
        <span className={cn(datum, "min-w-0 truncate")}>{found.key}</span>
      </th>
      <td colSpan={span - 1} className={cn(cellValue, prose, "px-3")}>
        <span className="flex flex-wrap items-center gap-2">
          <Chip tone="warn">undeclared</Chip>
          {folderName(found.folder)}
          <Provenance label={found.envSource} url={found.url} />
        </span>
      </td>
    </tr>
  );
}

function Toolbar() {
  return (
    <div
      data-slot="toolbar"
      className="flex h-12 min-w-0 items-stretch border border-b-0 border-border bg-card"
    >
      <EnvironmentPicker />
      <SearchField />
      <ActionsMenu />
    </div>
  );
}

function EnvironmentPicker() {
  const board = useTable();
  const chosen = new Set(board.selection);
  const tiersOn = board.selection.filter((id) => !id.includes("/")).length;
  const text = columnLabel(
    board.selection,
    board.options.filter((option) => option.absent === undefined).length,
  );
  const toggle = (id: string, on: boolean) =>
    board.select(
      on
        ? [...board.selection, id]
        : board.selection.filter((known) => known !== id && !known.startsWith(`${id}/`)),
    );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        data-action="environments"
        aria-label={`environments shown: ${text}`}
        className={cn(
          role.body,
          "flex shrink-0 items-center gap-2 border-r border-border px-3 font-medium whitespace-nowrap transition-colors outline-none hover:bg-muted focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset data-popup-open:bg-muted",
        )}
      >
        {text}
        <CaretUpDownIcon aria-hidden className="size-4 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-60 py-1">
        <MenuPrimitive.Group>
          <MenuPrimitive.GroupLabel className={cn(label, "block px-3 pt-2 pb-1.5")}>
            Show values for
          </MenuPrimitive.GroupLabel>
          {board.options.map((option) => (
            <Fragment key={option.id}>
              <PickItem
                id={option.id}
                on={chosen.has(option.id)}
                locked={(chosen.has(option.id) && tiersOn === 1) || option.absent !== undefined}
                dim={option.absent !== undefined}
                onChange={toggle}
              >
                {option.name}
                {option.absent && <span className={note}>{option.absent}</span>}
              </PickItem>
              {option.environments.map((found) => (
                <PickItem
                  key={found.id}
                  id={found.id}
                  on={chosen.has(found.id)}
                  nested
                  onChange={toggle}
                >
                  <span className={role.path}>{found.name}</span>
                  {found.orphaned && <span className={note}>no longer exists</span>}
                </PickItem>
              ))}
            </Fragment>
          ))}
        </MenuPrimitive.Group>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function PickItem({
  id,
  on,
  locked: held = false,
  dim = false,
  nested = false,
  onChange,
  children,
}: {
  id: string;
  on: boolean;
  locked?: boolean;
  dim?: boolean;
  nested?: boolean;
  onChange: (id: string, on: boolean) => void;
  children: ReactNode;
}) {
  return (
    <MenuPrimitive.CheckboxItem
      data-slot="environment-option"
      data-option={id}
      checked={on}
      disabled={held}
      closeOnClick={false}
      title={held && on ? "At least one environment stays shown" : undefined}
      onCheckedChange={(next) => onChange(id, next)}
      className={cn(
        role.body,
        "group/group-item flex cursor-default items-center gap-3 py-2 pr-3 outline-hidden select-none focus:bg-accent",
        dim && "opacity-60",
        nested ? "pl-9" : "pl-3",
      )}
    >
      <Box on={on ? "on" : "off"} />
      <span className="flex min-w-0 flex-1 items-baseline gap-2">{children}</span>
    </MenuPrimitive.CheckboxItem>
  );
}

function SearchField() {
  const board = useTable();
  const query = useValue(board.lead.search);
  const lensOn = useValue(board.lead.unfilledOnly);
  useSignals();
  const toFill = board.live
    .filter((column) => column.environment === "")
    .reduce((sum, column) => sum + column.store.unfilledLens.value, 0);
  return (
    <div className="relative min-w-0 flex-1">
      <MagnifyingGlassIcon
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        type="search"
        data-action="search"
        aria-label="search by name"
        placeholder="Search by name"
        className={cn(
          "h-full w-full border-0 bg-transparent pl-8 focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset dark:bg-transparent",
          toFill > 0 && "pr-28",
        )}
        value={query}
        onChange={(event) => board.setSearch(event.currentTarget.value)}
      />
      {toFill > 0 && (
        <Tip label={lensOn ? "Show every key" : "Show only the keys still to fill"}>
          <button
            type="button"
            data-action="unfilled-only"
            aria-pressed={lensOn}
            onClick={() => board.showUnfilled(!lensOn)}
            className={cn(
              role.meta,
              "absolute top-1/2 right-1 flex h-6 -translate-y-1/2 items-center gap-1 border px-2 text-warn tabular-nums transition-colors outline-none focus-visible:ring-1 focus-visible:ring-ring",
              lensOn ? "border-warn bg-warn/10" : "border-transparent hover:bg-muted",
            )}
          >
            <WarningIcon aria-hidden className="size-3.5" />
            {toFill} to fill
          </button>
        </Tip>
      )}
    </div>
  );
}

function ActionsMenu() {
  const board = useTable();
  const picker = useRef<HTMLInputElement>(null);
  const [into, setInto] = useState<{ store: VariablesStore; folder: string } | null>(null);
  useSignals();
  const tiers = board.live.filter((column) => column.environment === "");
  const multi = tiers.length > 1;
  const writable = tiers.filter((column) => column.store.ability.value.write);
  const copyable = writable.filter((column) => column.store.ability.value.reveal);
  const readable = board.live.filter(
    (column) => column.store.ability.value.reveal && column.store.visible.value.some(revealable),
  );
  const allShown = readable.length > 0 && readable.every((column) => column.store.shown.value);
  const grouped = tiers.filter((column) => column.store.optionalGroups.value.length > 0);
  if (copyable.length + writable.length + readable.length + grouped.length === 0) return null;
  const pick = (store: VariablesStore, folder: string) => {
    setInto({ store, folder });
    picker.current?.click();
  };
  const folderItems = (store: VariablesStore) => (
    <DropdownMenuGroup>
      <DropdownMenuLabel>Fill values in</DropdownMenuLabel>
      {["", ...(store.state.value?.matrix.columns ?? []).filter((folder) => folder !== "")].map(
        (folder) => (
          <DropdownMenuItem key={folder} onClick={() => pick(store, folder)}>
            <span className={role.path}>{folder === "" ? "root" : folder}</span>
          </DropdownMenuItem>
        ),
      )}
    </DropdownMenuGroup>
  );
  return (
    <>
      <input
        type="file"
        accept=".env,text/plain"
        className="sr-only"
        ref={picker}
        tabIndex={-1}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file && into) into.store.importFile(file, into.folder);
        }}
      />
      <DropdownMenu>
        <DropdownMenuTrigger
          data-action="actions"
          aria-label="Actions"
          className={cn(
            role.body,
            "flex shrink-0 items-center gap-1.5 border-l border-border px-3 font-medium whitespace-nowrap transition-colors outline-none hover:bg-muted focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset data-popup-open:bg-muted",
          )}
        >
          <LightningIcon aria-hidden weight="fill" className="hidden size-4 sm:block" />
          <span className="hidden sm:inline">Actions</span>
          <DotsThreeIcon aria-hidden weight="bold" className="size-4 sm:hidden" />
          <CaretDownIcon aria-hidden className="hidden size-3.5 sm:block" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          {copyable.length > 0 && (
            <DropdownMenuGroup>
              {copyable.map((column) => {
                const other = columnName(column.store.state.value?.other ?? "");
                const loading = column.store.copyLoading.value;
                return (
                  <DropdownMenuItem
                    key={column.id}
                    data-action="copy-other"
                    disabled={loading}
                    onClick={() => void column.store.openCopy()}
                  >
                    <ArrowLeftIcon />
                    {loading
                      ? "Reading…"
                      : multi
                        ? `Copy ${other} into ${column.label}`
                        : `Copy from ${other}`}
                  </DropdownMenuItem>
                );
              })}
            </DropdownMenuGroup>
          )}
          {writable.length > 0 && (
            <>
              {copyable.length > 0 && <DropdownMenuSeparator />}
              <DropdownMenuGroup>
                {writable.map((column) => (
                  <DropdownMenuSub key={column.id}>
                    <DropdownMenuSubTrigger data-action="import">
                      <UploadSimpleIcon />
                      {multi ? `Import .env into ${column.label}` : "Import .env"}
                    </DropdownMenuSubTrigger>
                    <DropdownMenuSubContent className="w-48">
                      {folderItems(column.store)}
                    </DropdownMenuSubContent>
                  </DropdownMenuSub>
                ))}
              </DropdownMenuGroup>
            </>
          )}
          {readable.length > 0 && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                data-action="reveal-all"
                onClick={allShown ? board.hideAll : board.revealAll}
              >
                {allShown ? <EyeSlashIcon /> : <EyeIcon />}
                {allShown ? "Hide all values" : "Reveal all values"}
              </DropdownMenuItem>
            </>
          )}
          {grouped.length > 0 && (
            <>
              <DropdownMenuSeparator />
              {grouped.map((column) => (
                <DropdownMenuSub key={column.id}>
                  <DropdownMenuSubTrigger data-action="optional-groups">
                    <StackIcon />
                    {multi ? `Optional groups in ${column.label}` : "Optional groups"}
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent className="w-96 py-1">
                    <StoreProvider store={column.store}>
                      <OptionalGroupList />
                    </StoreProvider>
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
              ))}
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}

function HiddenByGroups({ hidden }: { hidden: HiddenKey[] }) {
  const { ability, state, switchVariableGroup } = useStore();
  const current = useValue(state)!;
  const can = useValue(ability);
  const byGroup = new Map<string, string[]>();
  for (const found of hidden)
    byGroup.set(found.group, [...(byGroup.get(found.group) ?? []), found.key]);
  const switchable = can.write && current.values !== "unknown";
  return (
    <div data-slot="hidden-by-groups" className="flex flex-col gap-1.5 px-4 py-3">
      {[...byGroup].map(([group, keys]) => (
        <p key={group} className={cn(prose, "flex flex-wrap items-center gap-x-3 gap-y-1")}>
          <span>
            <span className={cn(datum, "text-foreground")}>{names(keys)}</span>{" "}
            {keys.length === 1 ? "is" : "are"} in <span className="text-foreground">{group}</span>,
            which is off
          </span>
          {switchable && (
            <Button
              variant="outline"
              size="xs"
              data-action="switch-on-group"
              onClick={() => switchVariableGroup(group, true)}
            >
              Switch on {group}
            </Button>
          )}
        </p>
      ))}
    </div>
  );
}

function Footer({ spread }: { spread: Spread }) {
  const { counts, unclassified } = legendOf(spread);
  return (
    <footer
      data-slot="legend"
      className={cn(
        note,
        "flex min-h-12 flex-wrap items-center gap-x-5 gap-y-1 border-t border-border px-4 py-2",
      )}
    >
      {!spread.flat && spread.groups.length > 0 && (
        <Legend Icon={FolderIcon} tint="text-amber" weight="fill">
          {plural(spread.groups.length, "folder")}
        </Legend>
      )}
      {(["plain", "sensitive", "secret"] as const).map(
        (kind) =>
          counts[kind] > 0 && (
            <Legend key={kind} Icon={classMarks[kind].Icon} tint={classMarks[kind].tint}>
              {counts[kind]} {kind}
            </Legend>
          ),
      )}
      {unclassified > 0 && (
        <Legend
          Icon={unclassifiedMark.Icon}
          tint={unclassifiedMark.tint}
          title={unclassifiedMark.says}
        >
          {unclassified} not classified
        </Legend>
      )}
    </footer>
  );
}

function Empty() {
  const { ability, search, state } = useStore();
  const can = useValue(ability);
  const current = useValue(state)!;
  const query = useValue(search);
  const text =
    query.trim() !== "" ? (
      <>No variable is named like “{query.trim()}”.</>
    ) : current.matrix.rows.length === 0 ? (
      <>
        No variables declared. Keys come from <code>defineEnv</code> in app code
        {can.write && ", or drop a .env file here to fill values"}.
      </>
    ) : (
      <>Nothing reads a variable here.</>
    );
  return <p className={cn(prose, "px-4 py-6")}>{text}</p>;
}

function FolderGroup({ group, open }: { group: SpreadGroup; open: boolean }) {
  const board = useTable();
  const { span } = useContext(Shape);
  const lead = board.lead;
  const lit = useValue(lead.spotlight);
  const readers = useValue(lead.state)!
    .matrix.apps.filter((app) => app.folder === group.folder)
    .map((app) => app.name);
  const header = useRef<HTMLTableRowElement>(null);
  useEffect(() => {
    if (lit !== group.folder) return;
    header.current?.scrollIntoView({ block: "center", behavior: "smooth" });
    lead.spotlighted();
  }, [lit, group.folder, lead]);
  return (
    <tbody
      data-group={group.folder}
      data-open={open}
      onDragOver={(event) => aimAt(lead, event, group.folder)}
      onDrop={(event) => dropInto(lead, event, group.folder)}
    >
      <tr
        ref={header}
        data-slot="group-row"
        className="cursor-pointer border-b border-border hover:bg-muted/40"
        onClick={() => board.toggleGroup(group.folder)}
      >
        <th
          scope="rowgroup"
          className={cn("py-2.5 pr-4 text-left font-normal", indent[0])}
          colSpan={span}
        >
          <span className="flex min-w-0 flex-wrap items-center gap-2.5">
            <button
              type="button"
              aria-expanded={open}
              aria-label={`${open ? "collapse" : "expand"} ${group.folder}`}
              className="-m-1 inline-flex size-6 shrink-0 items-center justify-center p-1 text-muted-foreground"
              onClick={(event) => {
                event.stopPropagation();
                board.toggleGroup(group.folder);
              }}
            >
              <CaretRightIcon
                className={cn(glyph.control, "transition-transform", open && "rotate-90")}
              />
            </button>
            <FolderIcon weight="fill" className={cn(glyph.control, "shrink-0 text-amber")} />
            <span className={pathName}>{group.folder}</span>
            <span className={note}>{plural(group.keys, "key")}</span>
            {readers.length > 0 && <span className={note}>read by {names(readers)}</span>}
            {group.unfilled > 0 && (
              <Chip tone="warn" data-slot="unfilled-count">
                {group.unfilled} to fill
              </Chip>
            )}
          </span>
        </th>
      </tr>
      {open &&
        group.lines.map((line) => <KeyRow line={line} flat={false} depth={1} key={line.id} />)}
      {open && group.keys === 0 && (
        <tr className="border-b border-border">
          <td colSpan={span} className={cn(prose, "py-3 pr-4", indent[1])}>
            Nothing set here — every key inherits the root.
          </td>
        </tr>
      )}
    </tbody>
  );
}

function describe(variant: Variant): string {
  const { key, folder: where, environment: env } = variant.at;
  const place = where === "" ? "the root" : where;
  return env === "" ? `${key} in ${place}` : `${key} in ${place} for ${env}`;
}

function KeyRow({ line, flat, depth }: { line: SpreadLine; flat: boolean; depth: number }) {
  const board = useTable();
  const { multi } = useContext(Shape);
  const at = line.lines.findIndex((found) => found !== undefined);
  const head = line.lines[at]!;
  const headStore = board.columns[at]!.store!;
  const picked = useValue(headStore.selected).has(coordinateKey(head.variant.at));
  return (
    <>
      <tr
        data-slot="key-row"
        data-selected={picked}
        className={cn(
          rowHeight,
          "group/row border-b border-border transition-colors hover:bg-muted/40",
          picked && "bg-muted",
        )}
      >
        <StoreProvider store={headStore}>
          <KeyHead line={line} head={head} flat={flat} depth={depth} picked={picked} />
        </StoreProvider>
        {board.columns.map((column, index) => (
          <ValueCell column={column} line={line.lines[index]} key={column.id} />
        ))}
      </tr>
      {board.columns.map((column, index) => {
        const found = line.lines[index];
        if (!found || !column.store) return null;
        return (
          <StoreProvider store={column.store} key={column.id}>
            <Notes line={found} depth={depth} label={multi ? column.label : undefined} />
          </StoreProvider>
        );
      })}
    </>
  );
}

function KeyHead({
  line,
  head,
  flat,
  depth,
  picked,
}: {
  line: SpreadLine;
  head: KeyLine;
  flat: boolean;
  depth: number;
  picked: boolean;
}) {
  const board = useTable();
  const { multi } = useContext(Shape);
  const { optionalGroups } = useStore();
  useSignals();
  const { row, variant } = head;
  const open = line.lines.some((found) => found !== undefined && editable(found.variant));
  const showBoxes = picked || board.live.some((column) => column.store.selected.value.size > 0);
  const wanting = board.columns.filter((column, index) => {
    const found = line.lines[index];
    if (!found || !column.store) return false;
    return (
      found.variant.missing ||
      found.needed ||
      column.store.missingVariableGroupCells.value.has(coordinateKey(found.variant.at))
    );
  });
  const needed = line.lines.some((found) => found?.needed === true);
  const optional = useValue(optionalGroups).some((group) => group.group.key === row.group);
  return (
    <th
      scope="row"
      className={cn(
        cellKey,
        indent[depth] ?? indent[2],
        multi && pinned,
        multi && picked && "bg-muted",
      )}
    >
      <div className="flex min-w-0 items-center gap-2.5 overflow-x-clip [overflow-clip-margin:4px]">
        <span className={cn(gutter, "relative")}>
          <span
            className={cn(
              "flex transition-opacity",
              open && "group-focus-within/row:opacity-0 group-hover/row:opacity-0",
              open && showBoxes && "opacity-0",
            )}
          >
            <ClassMark of={row.class} unclassified={row.unclassified === true} />
          </span>
          {open && (
            <Checkbox
              aria-label={`select ${describe(variant)}`}
              checked={picked}
              onCheckedChange={(on) => board.toggleRow(line, on)}
              className={cn(
                "absolute inset-0 opacity-0 transition-opacity group-focus-within/row:opacity-100 group-hover/row:opacity-100 focus-visible:opacity-100",
                showBoxes && "opacity-100",
              )}
            />
          )}
        </span>
        <Tip label={row.key.length > 32 ? row.key : undefined}>
          <span className={cn(datum, "max-w-[70%] shrink-0 truncate")}>{row.key}</span>
        </Tip>
        {row.description && (
          <Tip label={row.description}>
            <span
              data-slot="description"
              className={cn(note, "min-w-0 shrink-[4] truncate font-normal")}
            >
              {row.description}
            </span>
          </Tip>
        )}
        <span className="flex shrink-0 items-center gap-2">
          {flat && variant.at.folder !== "" && (
            <ChipButton onClick={() => board.revealGroup(variant.at.folder)}>
              {folderName(variant.at.folder)}
            </ChipButton>
          )}
          {optional && (
            <Tip label={`in the optional group ${row.group}`}>
              <Chip tone="muted" data-slot="group">
                {row.group}
              </Chip>
            </Tip>
          )}
          {wanting.length > 0 && (
            <Tip
              label={
                multi ? `needed in ${names(wanting.map((column) => column.label))}` : undefined
              }
            >
              <Chip tone="warn" data-slot="missing">
                {needed ? "deploy needs this" : "required"}
              </Chip>
            </Tip>
          )}
        </span>
      </div>
    </th>
  );
}

function ValueCell({ column, line }: { column: Column; line: KeyLine | undefined }) {
  if (!column.store) {
    return (
      <td className={cellValue}>
        <Tip label={`${column.label} values are unavailable`}>
          <span className={cn(rowHeight, "flex items-center px-3 text-dim")}>
            <CloudSlashIcon aria-label="unavailable" className={glyph.inline} />
          </span>
        </Tip>
      </td>
    );
  }
  if (!line) {
    return (
      <td className={cellValue}>
        <Tip label={`not read in ${column.label}`}>
          <span className={cn(rowHeight, "flex items-center px-3 text-dim")}>
            <MinusIcon aria-label={`not read in ${column.label}`} className={glyph.inline} />
          </span>
        </Tip>
      </td>
    );
  }
  return (
    <StoreProvider store={column.store}>
      <ColumnCell line={line} />
    </StoreProvider>
  );
}

function ColumnCell({ line }: { line: KeyLine }) {
  const { variant } = line;
  if (!editable(variant)) {
    return (
      <td className={cellValue}>
        <Tip label={`not read in ${folderName(variant.at.folder)}`}>
          <span className={cn(rowHeight, "flex items-center px-3 text-dim")}>
            <MinusIcon
              aria-label={`not read in ${folderName(variant.at.folder)}`}
              className={glyph.inline}
            />
          </span>
        </Tip>
      </td>
    );
  }
  return (
    <td className={cellValue}>
      <div
        data-slot="field"
        className={cn(
          rowHeight,
          "group/field relative flex min-w-0 items-stretch transition-colors hover:bg-foreground/5 has-focus-visible:ring-2 has-focus-visible:ring-ring/60 has-focus-visible:ring-inset",
        )}
      >
        <Value line={line} />
        <CellTools line={line} />
      </div>
    </td>
  );
}

function Notes({
  line,
  depth,
  label: column,
}: {
  line: KeyLine;
  depth: number;
  label?: string | undefined;
}) {
  const { span } = useContext(Shape);
  const { baselines, problems, revealErrors } = useStore();
  const { variant } = line;
  const key = coordinateKey(variant.at);
  const trouble = useValue(problems).get(key);
  const unreadable = useValue(revealErrors).get(key);
  const revealed = useValue(baselines);
  if (!trouble && !unreadable && !variant.orphaned && !variant.problem) return null;
  return (
    <tr data-slot="key-notes" className="border-b border-border">
      <td colSpan={span} className={cn("py-2 pr-4", noteIndent[depth] ?? noteIndent[2])}>
        <div className="flex flex-col gap-1">
          {column && <span className={label}>{column}</span>}
          {trouble && (
            <Fault>
              {trouble.kind === "conflict"
                ? `Changed underneath you — now ${stored(variant, revealed.get(key))}. Nothing was written.`
                : trouble.message}
            </Fault>
          )}
          {unreadable && <Fault>could not reveal: {unreadable}</Fault>}
          {variant.orphaned && (
            <span className={cn(role.meta, "text-body")}>
              {variant.at.environment} no longer exists — nothing reads it
            </span>
          )}
          {variant.problem && <Fault>fails its schema: {variant.problem}</Fault>}
          {variant.problem &&
            variant.owner &&
            (variant.owner.url ? (
              <OpenIn owner={variant.owner.id} url={variant.owner.url} />
            ) : (
              <span className={cn(role.meta, "text-body")}>fix it in {variant.owner.id}</span>
            ))}
        </div>
      </td>
    </tr>
  );
}

function AwaitingDeploy() {
  const { state } = useStore();
  const current = useValue(state)!;
  const { changes, places } = awaitingDeployOf(current);
  if (changes === 0) return null;
  const commands = [
    ...new Set(places.map((place) => redeployCommand(current.tier, place.environment))),
  ];
  return (
    <div
      data-slot="awaiting-deploy"
      role="status"
      className={cn(
        note,
        "flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 border-b border-border px-4 py-2.5",
      )}
    >
      <Chip tone="warn">not live</Chip>
      <span className="text-body">
        {plural(changes, "saved change")} {changes === 1 ? "waits" : "wait"} for a redeploy of{" "}
        {awaitingLine(current.tier, places)}.
      </span>
      {commands.map((command) => (
        <code key={command} className={cn(role.mono, "bg-chip px-1 text-foreground")}>
          {command}
        </code>
      ))}
    </div>
  );
}

function Value({ line }: { line: KeyLine }) {
  const { ability, baselines, drafts, focused, focusing, problems, setDraft, state } = useStore();
  const { variant } = line;
  const tier = useValue(state)!.tier;
  const key = coordinateKey(variant.at);
  const known = useValue(baselines);
  const typed = useValue(drafts);
  const trouble = useValue(problems);
  const wanted = useValue(focusing);
  const can = useValue(ability);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (wanted !== key) return;
    input.current?.focus();
    focused();
  }, [wanted, key]);
  if (variant.reference) {
    return <Linked variant={variant} reference={variant.reference} />;
  }
  if (variant.owner && locked(variant) && !variant.set) {
    return <Absent owner={variant.owner} awaitingApproval={variant.awaitingApproval === true} />;
  }
  const revealed = known.has(key);
  const draft = typed.get(key) ?? baselineOf(variant.at, known);
  const dirty = isDirty(variant.at, typed, known);
  const problem = trouble.get(key);
  const concealing = variant.set && !revealed;
  const marks = [
    dirty && (
      <Chip tone="accent" data-slot="unsaved" key="unsaved">
        unsaved
      </Chip>
    ),
    problem && (
      <Chip tone="bad" key="problem">
        {problem.kind === "conflict" ? "conflict" : "failed"}
      </Chip>
    ),
    !dirty && variant.awaiting && (
      <Tip
        label={`saved; ${awaitingLine(tier, variant.awaiting)} still run the value from the last deploy`}
        key="not-live"
      >
        <Chip tone="warn" data-slot="not-live">
          not live
        </Chip>
      </Tip>
    ),

    variant.kind === "environment" && variant.set && !variant.orphaned && (
      <Tip label={`set for ${variant.at.environment} alone`} key="override">
        <Chip>override</Chip>
      </Tip>
    ),
    variant.orphaned && (
      <Chip tone="warn" key="orphaned">
        orphaned
      </Chip>
    ),
    variant.at.environment === "" && line.overrides.length > 0 && (
      <Overrides key="overrides" line={line} tier={tier} />
    ),
  ].filter(Boolean);
  return (
    <div className="relative flex min-w-0 flex-1 items-stretch">
      <Input
        ref={input}
        type="search"
        role="textbox"
        aria-autocomplete="none"
        enterKeyHint="done"
        data-slot="value-input"
        data-dirty={dirty}
        className={cn(
          "peer",
          role.mono,
          "h-full min-w-0 flex-1 appearance-none rounded-none border-0 bg-transparent px-3 placeholder:font-sans focus-visible:border-0 focus-visible:ring-0 dark:bg-transparent [&::-webkit-search-cancel-button]:appearance-none [&::-webkit-search-decoration]:appearance-none",
          concealing && "placeholder:font-mono placeholder:text-foreground",
          dirty && "bg-electric/5 text-foreground",
        )}
        value={draft}
        spellCheck={false}
        disabled={variant.orphaned || variant.unknown || !can.write || locked(variant)}
        placeholder={
          variant.unknown
            ? "unknown"
            : !variant.set
              ? line.inherits !== null
                ? ""
                : ""
              : revealed
                ? ""
                : maskText
        }
        aria-label={`value of ${describe(variant)}`}
        onChange={(event) => setDraft(variant.at, event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") event.preventDefault();
        }}
      />
      {!variant.set && !variant.unknown && draft === "" && (
        <EmptyMark
          inherits={
            line.inherits === null ? null : line.inherits === "root" ? "root" : columnName(tier)
          }
          wanted={variant.missing || line.needed}
          creates={variant.writesToEnvSource ? variant.owner?.id : undefined}
        />
      )}
      {marks.length > 0 && (
        <span className="flex max-w-1/2 shrink items-center gap-1 overflow-hidden pr-1.5 pl-1">
          {marks}
        </span>
      )}
    </div>
  );
}

function Overrides({ line, tier }: { line: KeyLine; tier: string }) {
  const board = useTable();
  const ids = line.overrides.map((environment) => columnId(tier, environment));
  const hidden = ids.filter((id) => !board.selection.includes(id));
  const where = `${names(line.overrides)}${line.orphaned ? "; one names an environment that no longer exists" : ""}`;
  return (
    <Tip
      label={hidden.length > 0 ? `overridden in ${where} · show them` : `overridden in ${where}`}
    >
      <ChipButton
        data-slot="overrides"
        tone={line.orphaned ? "warn" : "default"}
        disabled={hidden.length === 0}
        onClick={() => board.select([...board.selection, ...hidden])}
      >
        {plural(line.overrides.length, "override")}
      </ChipButton>
    </Tip>
  );
}

function EmptyMark({
  inherits,
  wanted,
  creates,
}: {
  inherits: string | null;
  wanted: boolean;
  creates: string | undefined;
}) {
  const says =
    inherits !== null
      ? `inherits ${inherits}`
      : creates
        ? `not set · saving creates it in ${creates}`
        : wanted
          ? "not set · required"
          : "not set";
  const Mark = inherits !== null ? ArrowBendLeftUpIcon : CircleDashedIcon;
  return (
    <span
      data-slot="empty-mark"
      className={cn(
        role.meta,
        "pointer-events-none absolute inset-y-0 left-3 flex items-center gap-1.5 transition-opacity peer-focus-visible:opacity-0",
        wanted && inherits === null ? "text-warn" : "text-dim",
      )}
    >
      <Mark aria-hidden className={glyph.inline} />
      <span className={inherits === null ? "sr-only" : undefined}>{says}</span>
    </span>
  );
}

function Absent({ owner, awaitingApproval }: { owner: Owner; awaitingApproval: boolean }) {
  return (
    <div
      data-slot="absent-in-env-source"
      className={cn(prose, "flex min-w-0 flex-1 items-center gap-3 px-3")}
    >
      <span className="shrink-0">
        {awaitingApproval ? `waits for approval in ${owner.id}` : `not set in ${owner.id}`}
      </span>
      {owner.url && <OpenIn owner={owner.id} url={owner.url} />}
    </div>
  );
}

function Linked({ variant, reference }: { variant: Variant; reference: Reference }) {
  const { baselines } = useStore();
  const key = coordinateKey(variant.at);
  const value = useValue(baselines).get(key);
  return (
    <div className="flex min-w-0 flex-1 items-center gap-1.5 px-3">
      <Tip label={`reads ${referenceLine(reference)} · v${variant.version}`}>
        <Chip tone="ink" className="min-w-0 shrink">
          <ArrowRightIcon className="shrink-0" />
          <span className="truncate">reads {referenceLine(reference)}</span>
        </Chip>
      </Tip>
      {value !== undefined ? (
        <span className={cn(role.mono, "min-w-0 truncate text-stored")}>{value}</span>
      ) : (
        <span className={cn(role.mono, "shrink-0 text-muted-foreground")}>{maskText}</span>
      )}
    </div>
  );
}

function stored(variant: Variant, value: string | undefined): string {
  if (variant.class === "secret") return `v${variant.version} (secrets stay out of the browser)`;
  if (value === undefined) return `v${variant.version}`;
  return `v${variant.version}: ${value}`;
}

function CellTools({ line }: { line: KeyLine }) {
  const { ability, baselines, copyValue, dismiss, hide, openDrawer, reveal } = useStore();
  const { variant } = line;
  const revealed = useValue(baselines).has(coordinateKey(variant.at));
  const can = useValue(ability);
  const [copied, setCopied] = useState(false);
  const showValue = can.reveal && revealable(variant);
  const what = describe(variant);
  return (
    <span
      data-slot="cell-tools"
      className="hidden shrink-0 items-center gap-0.5 pr-1 group-focus-within/field:flex group-hover/field:flex"
    >
      {showValue && (
        <Tip label={revealed ? "Hide" : "Reveal"}>
          <Button
            variant="ghost"
            size="icon-sm"
            data-action="reveal"
            aria-pressed={revealed}
            aria-label={`${revealed ? "hide" : "reveal"} the value of ${what}`}
            onClick={() => (revealed ? hide([variant.at]) : void reveal([variant.at]))}
          >
            {revealed ? <EyeSlashIcon /> : <EyeIcon />}
          </Button>
        </Tip>
      )}
      {showValue && (
        <Tip label={copied ? "Copied" : "Copy"}>
          <Button
            variant="ghost"
            size="icon-sm"
            data-action="copy"
            aria-label={`copy the value of ${what}`}
            onClick={() =>
              void copyValue(variant.at).then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1200);
              })
            }
          >
            {copied ? <CheckIcon /> : <CopyIcon />}
          </Button>
        </Tip>
      )}
      {variant.owner?.url && (
        <Tip label={`Open in ${variant.owner.id}`}>
          <Button
            variant="ghost"
            size="icon-sm"
            data-action="open-in-env-source"
            aria-label={`open ${what} in ${variant.owner.id}`}
            render={<a href={variant.owner.url} target="_blank" rel="noreferrer" />}
          >
            <ArrowSquareOutIcon />
          </Button>
        </Tip>
      )}
      <Tip label={"Details and history"}>
        <Button
          variant="ghost"
          size="icon-sm"
          data-action="details"
          aria-haspopup="dialog"
          aria-label={`details and history of ${what}`}
          onClick={() => openDrawer(variant.at)}
        >
          <ClockCounterClockwiseIcon />
        </Button>
      </Tip>
      {variant.extra && (
        <Tip label={"Dismiss this empty row"}>
          <Button
            variant="ghost"
            size="icon-sm"
            data-action="dismiss"
            aria-label={`dismiss the empty row of ${what}`}
            onClick={() => dismiss(variant.at)}
          >
            <XIcon />
          </Button>
        </Tip>
      )}
    </span>
  );
}
