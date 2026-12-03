import { parseDotenv } from "./dotenv";
import {
  abilityOf,
  applyDotenv,
  baselineOf,
  blockedVariableGroupColumns,
  type Coordinate,
  type CopyPlan,
  catalogueOf,
  coordinateKey,
  type DropOutcome,
  dirtyEntries,
  editable,
  environmentsOf,
  listingOf,
  missingSet,
  missingVariableGroupCellsOf,
  names,
  optionalGroupsOf,
  type Problem,
  planCopy,
  plural,
  reduceSave,
  removeSummary,
  revealable,
  type SaveResult,
  type State,
  saveSummary,
  stillMissingOf,
  unfilledLensCount,
  type VariableGroupMember,
  type VariableGroupPending,
  type VariableGroupState,
  type Version,
  variableGroupBlockLine,
  variableGroupColumn,
  variableGroupColumnKey,
  variableGroupOn,
  variableGroupStateOf,
  variableGroupStatesOf,
  variantsOf,
} from "./model";
import {
  conflict,
  port,
  type Revealed,
  sessionPort,
  VariablesError,
  type VariablesPort,
} from "./port";
import { computed, signal } from "./signals";

export interface Removal {
  cells: { at: Coordinate; version: number }[];
}

export interface CopyDialog {
  tier: string;
  plan: CopyPlan;
  chosen: ReadonlySet<string>;
  overwriting: boolean;
  open: ReadonlySet<string>;
  busy: boolean;
  error: string | null;
}

interface Offered {
  derived: VariableGroupState;
  members: VariableGroupMember[];
}

export interface StoreHooks {
  written?: () => void;
}

export interface StoreSeed {
  state?: State | null;
  environment?: string;
  search?: string;
  unfilledOnly?: boolean;
  expanded?: ReadonlySet<string>;
}

export function createStore(own?: VariablesPort, hooks: StoreHooks = {}, seed: StoreSeed = {}) {
  const portOf = (): VariablesPort => own ?? port();

  const state = signal<State | null>(seed.state ?? null);
  const saving = signal(false);
  const farewell = signal<string | null>(null);

  const environment = signal(seed.environment ?? "");
  const search = signal(seed.search ?? "");
  const unfilledOnly = signal(seed.unfilledOnly ?? false);
  const selected = signal<ReadonlySet<string>>(new Set());
  const extras = signal<readonly Coordinate[]>([]);
  const awaitingApproval = signal<ReadonlySet<string>>(new Set());
  const expanded = signal<ReadonlySet<string>>(seed.expanded ?? new Set());
  const spotlight = signal<string | null>(null);
  const focusing = signal<string | null>(null);

  const drafts = signal<ReadonlyMap<string, string>>(new Map());
  const variableGroupRemovals = signal<ReadonlySet<string>>(new Set());
  const variableGroupsOn = signal<ReadonlySet<string>>(new Set());
  const baselines = signal<ReadonlyMap<string, string>>(new Map());
  const revealErrors = signal<ReadonlyMap<string, string>>(new Map());
  const problems = signal<ReadonlyMap<string, Problem>>(new Map());
  const outcome = signal<{ text: string; tone?: "error" } | null>(null);

  const dragTarget = signal<string | null>(null);
  const dropped = signal<(DropOutcome & { name: string }) | null>(null);

  const removing = signal<Removal | null>(null);

  const copying = signal<CopyDialog | null>(null);
  const copyLoading = signal(false);

  const drawer = signal<Coordinate | null>(null);
  const history = signal<Version[] | null>(null);
  const historyError = signal<string | null>(null);

  const emptyState: State = {
    slug: "",
    tier: "",
    other: "",
    environments: [],
    matrix: { columns: [], rows: [], apps: [] },
  };

  const ability = computed(() => abilityOf(state.value));

  const catalogue = computed(() =>
    catalogueOf(state.value ?? emptyState, extras.value, awaitingApproval.value),
  );

  const variants = computed(() => catalogue.value.variants);

  const environments = computed(() => (state.value ? environmentsOf(state.value) : []));

  const dirty = computed(() => dirtyEntries(catalogue.value, drafts.value, baselines.value));

  const pending = computed(
    () =>
      dirty.value.length +
      [...variableGroupRemovals.value].filter((key) => {
        const variant = variants.value.get(key);
        return variant?.set === true && !variant.reference && !variant.owner;
      }).length,
  );

  const missing = computed(() => missingSet(state.value?.recovery));

  const unfilledLens = computed(() =>
    unfilledLensCount(state.value ?? emptyState, catalogue.value, missing.value),
  );

  function variableGroupPending(): VariableGroupPending {
    return {
      drafts: drafts.value,
      removals: variableGroupRemovals.value,
      switchedOn: variableGroupsOn.value,
    };
  }

  const variableGroupStates = computed(() => {
    const current = state.value ?? emptyState;
    const pending = variableGroupPending();
    const base = variableGroupStatesOf(current, "", pending);
    if (environment.value === "") return base;
    return [...base, ...variableGroupStatesOf(current, environment.value, pending)];
  });

  const missingVariableGroupCells = computed(() =>
    missingVariableGroupCellsOf(variableGroupStates.value),
  );

  const variableGroupStatesHere = computed(() =>
    variableGroupStates.value.filter((derived) => derived.environment === environment.value),
  );

  const offVariableGroupColumns = computed(
    () =>
      new Set(
        variableGroupStatesHere.value
          .filter((derived) => !variableGroupOn(derived))
          .map((derived) =>
            variableGroupColumnKey(derived.group.key, derived.folder, derived.environment),
          ),
      ) as ReadonlySet<string>,
  );

  const optionalGroups = computed(() =>
    optionalGroupsOf(
      state.value ?? emptyState,
      variableGroupStatesHere.value,
      variants.value,
      variableGroupRemovals.value,
    ),
  );

  function switchVariableGroup(group: string, on: boolean): void {
    const mine = variableGroupStatesHere.value.filter((derived) => derived.group.key === group);
    const rooted = mine.some((derived) => derived.folder === "");
    const touched = mine.flatMap((derived) => {
      const inheritsRoot = (member: VariableGroupMember) =>
        rooted &&
        derived.folder !== "" &&
        member.coordinates.some((coordinate) => coordinate.folder === "");
      const applied = applyVariableGroup(
        group,
        derived.folder,
        on,
        (member) => !inheritsRoot(member),
      );
      return applied ? [applied] : [];
    });
    if (on) settleOn(touched);
  }

  const listing = computed(() =>
    listingOf(state.value ?? emptyState, catalogue.value, missing.value, {
      environment: environment.value,
      query: search.value,
      unfilledOnly: unfilledOnly.value,
      off: offVariableGroupColumns.value,
    }),
  );

  const visible = computed(() => {
    const shown = listing.value;
    const lines = [
      ...shown.keys,
      ...shown.groups
        .filter((group) => expanded.value.has(group.folder))
        .flatMap((group) => group.lines),
    ];
    return lines.filter((line) => editable(line.variant)).map((line) => line.variant);
  });

  const stillMissing = computed(() =>
    stillMissingOf(catalogue.value, missing.value, drafts.value, baselines.value),
  );

  const finishing = signal(false);
  const finishError = signal<string | null>(null);

  async function load(): Promise<void> {
    try {
      state.value = await portOf().read();
    } catch (thrown) {
      farewell.value = `Could not read this project's variables: ${message(thrown)}`;
      return;
    }
    void attend();
    unfilledOnly.value = stillMissing.value.length > 0;
    expanded.value = new Set(
      listing.value.groups.filter((group) => group.unfilled > 0).map((group) => group.folder),
    );
  }

  async function attend(): Promise<void> {
    const session = sessionPort();
    if (session === null) return;
    while (farewell.value === null) {
      try {
        await session.attend();
      } catch {}
      if (farewell.value !== null) return;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }

  function message(thrown: unknown): string {
    return thrown instanceof Error ? thrown.message : String(thrown);
  }

  async function refresh(notify = true): Promise<void> {
    try {
      state.value = await portOf().read();
      if (notify) hooks.written?.();
    } catch (thrown) {
      outcome.value = {
        text: `The page could not re-read the variables, so what is on screen may be out of date: ${message(thrown)}`,
        tone: "error",
      };
    }
  }

  function toggleGroup(folder: string): void {
    const next = new Set(expanded.value);
    if (!next.delete(folder)) next.add(folder);
    expanded.value = next;
  }

  function expand(folder: string): void {
    if (folder === "" || expanded.value.has(folder)) return;
    expanded.value = new Set([...expanded.value, folder]);
  }

  function revealGroup(folder: string): void {
    search.value = "";
    unfilledOnly.value = false;
    expand(folder);
    spotlight.value = folder;
  }

  function spotlighted(): void {
    spotlight.value = null;
  }

  function focused(): void {
    focusing.value = null;
  }

  function pickEnvironment(name: string): void {
    environment.value = name;
    selected.value = new Set();
  }

  function setSearch(text: string): void {
    search.value = text;
    selected.value = new Set();
  }

  function showUnfilled(on: boolean): void {
    unfilledOnly.value = on;
    selected.value = new Set();
  }

  function toggleSelected(at: Coordinate): void {
    const next = new Set(selected.value);
    const key = coordinateKey(at);
    if (!next.delete(key)) next.add(key);
    selected.value = next;
  }

  function selectVisible(on: boolean): void {
    selected.value = on ? new Set(visible.value.map((v) => coordinateKey(v.at))) : new Set();
  }

  function clearSelection(): void {
    selected.value = new Set();
  }

  function remember(at: Coordinate): void {
    if (variants.value.has(coordinateKey(at))) return;
    extras.value = [...extras.value, at];
  }

  function addOverride(at: Coordinate): void {
    remember(at);
    environment.value = at.environment;
    search.value = "";
    unfilledOnly.value = false;
    selected.value = new Set();
    expand(at.folder);
    focusing.value = coordinateKey(at);
  }

  function setFor(at: Coordinate): void {
    remember(at);
    expand(at.folder);
    focusing.value = coordinateKey(at);
  }

  function dismiss(at: Coordinate): void {
    const key = coordinateKey(at);
    extras.value = extras.value.filter((extra) => coordinateKey(extra) !== key);
    const next = new Map(drafts.value);
    next.delete(key);
    drafts.value = next;
  }

  function setDraft(at: Coordinate, value: string): void {
    remember(at);
    const key = coordinateKey(at);
    const next = new Map(drafts.value);
    if (value === baselineOf(at, baselines.value)) next.delete(key);
    else next.set(key, value);
    drafts.value = next;
  }

  function discard(): void {
    drafts.value = new Map();
    variableGroupRemovals.value = new Set();
    variableGroupsOn.value = new Set();
    problems.value = new Map();
    outcome.value = null;
  }

  async function reveal(cells: readonly Coordinate[]): Promise<void> {
    const asked = cells.filter((at) => {
      const variant = variants.value.get(coordinateKey(at));
      return variant !== undefined && revealable(variant);
    });
    if (asked.length === 0) return;
    let read: Revealed;
    try {
      read = await portOf().reveal(asked);
    } catch (thrown) {
      const errors = new Map(revealErrors.value);
      for (const at of asked) errors.set(coordinateKey(at), message(thrown));
      revealErrors.value = errors;
      return;
    }
    const values = new Map(baselines.value);
    const errors = new Map(revealErrors.value);
    for (const found of read.values) {
      values.set(coordinateKey(found), found.value);
      errors.delete(coordinateKey(found));
    }
    for (const failed of read.errors) {
      errors.set(coordinateKey(failed), failed.error);
      values.delete(coordinateKey(failed));
    }
    baselines.value = values;
    revealErrors.value = errors;
  }

  function hide(cells: readonly Coordinate[]): void {
    const values = new Map(baselines.value);
    const errors = new Map(revealErrors.value);
    for (const at of cells) {
      values.delete(coordinateKey(at));
      errors.delete(coordinateKey(at));
    }
    baselines.value = values;
    revealErrors.value = errors;
  }

  const shown = computed(() => {
    const open = visible.value.filter(revealable);
    return open.length > 0 && open.every((v) => baselines.value.has(coordinateKey(v.at)));
  });

  function toggleRevealVisible(): void {
    const cells = visible.value.filter(revealable).map((v) => v.at);
    if (shown.value) hide(cells);
    else void reveal(cells);
  }

  function chosen(): Coordinate[] {
    return variantsOf(catalogue.value)
      .filter((v) => selected.value.has(coordinateKey(v.at)))
      .map((v) => v.at);
  }

  function revealSelected(): Promise<void> {
    return reveal(chosen());
  }

  function hideSelected(): void {
    hide(chosen());
  }

  async function copyValue(at: Coordinate): Promise<void> {
    const key = coordinateKey(at);
    const variant = variants.value.get(key);
    if (!variant || !revealable(variant)) return;
    let value = baselines.value.get(key);
    if (value === undefined) {
      try {
        const read = await portOf().reveal([at]);
        value = read.values.find((found) => coordinateKey(found) === key)?.value;
      } catch (thrown) {
        outcome.value = {
          text: `Could not read ${at.key} to copy it: ${message(thrown)}`,
          tone: "error",
        };
        return;
      }
    }
    if (value === undefined) {
      outcome.value = { text: `Could not read ${at.key} to copy it.`, tone: "error" };
      return;
    }
    try {
      await navigator.clipboard.writeText(value);
      outcome.value = { text: `Copied ${at.key}` };
    } catch (thrown) {
      outcome.value = { text: `Could not copy: ${message(thrown)}`, tone: "error" };
    }
  }

  async function attempt(at: Coordinate, run: () => Promise<unknown>): Promise<SaveResult> {
    try {
      await run();
      return { at, ok: true };
    } catch (thrown) {
      return {
        at,
        ok: false,
        status: thrown instanceof VariablesError ? thrown.status : 0,
        message: message(thrown),
      };
    }
  }

  function applyResults(results: SaveResult[]): ReturnType<typeof reduceSave> {
    const reduced = reduceSave(drafts.value, baselines.value, problems.value, results);
    drafts.value = reduced.drafts;
    baselines.value = reduced.baselines;
    problems.value = reduced.problems;
    return reduced;
  }

  async function save(): Promise<void> {
    const pending = dirty.value;
    if ((pending.length === 0 && variableGroupRemovals.value.size === 0) || saving.value) return;
    const states = variableGroupStates.value;
    const blocked = blockedVariableGroupColumns(states);
    const open = (at: Coordinate) => !blocked.has(variableGroupColumn(at.folder, at.environment));
    const savable = pending.filter((draft) => open(draft.at));
    const dropping = [...variableGroupRemovals.value].flatMap((key) => {
      const variant = variants.value.get(key);
      return variant?.set && !variant.reference && !variant.owner && open(variant.at)
        ? [variant]
        : [];
    });
    const refused = blocked.size === 0 ? null : variableGroupBlockLine(states);
    if (savable.length === 0 && dropping.length === 0) {
      if (refused) outcome.value = { text: refused, tone: "error" };
      return;
    }
    saving.value = true;
    outcome.value = null;
    const created: Coordinate[] = [];
    const updated: Coordinate[] = [];
    const awaiting: Coordinate[] = [];
    const envSource = state.value?.envSource?.id;
    try {
      const results = await Promise.all(
        savable.map((draft) =>
          attempt(draft.at, async () => {
            const variant = variants.value.get(coordinateKey(draft.at));
            if (variant?.writesToEnvSource) {
              const answer = await portOf().setInEnvSource(draft.at, draft.value);
              (answer.awaitingApproval ? awaiting : variant.set ? updated : created).push(draft.at);
              return;
            }
            await portOf().set(draft.at, draft.value, draft.version);
          }),
        ),
      );
      const removed = await Promise.all(
        dropping.map((variant) =>
          attempt(variant.at, () => portOf().remove(variant.at, variant.version)),
        ),
      );
      if (awaiting.length > 0) {
        awaitingApproval.value = new Set([
          ...awaitingApproval.value,
          ...awaiting.map(coordinateKey),
        ]);
      }
      const attempted = new Set(dropping.map((variant) => coordinateKey(variant.at)));
      variableGroupRemovals.value = new Set([
        ...[...variableGroupRemovals.value].filter((key) => !attempted.has(key)),
        ...removed.filter((result) => !result.ok).map((result) => coordinateKey(result.at)),
      ]);
      await refresh();
      const reduced = applyResults(results);
      const switched = variableGroupsOn.value;
      variableGroupsOn.value = new Set(
        variableGroupStates.value
          .filter((derived) => derived.status === "off")
          .map((derived) =>
            variableGroupColumnKey(derived.group.key, derived.folder, derived.environment),
          )
          .filter((key) => switched.has(key)),
      );
      const cleared = removed.filter((result) => result.ok).length;
      const sent = new Set([...created, ...updated, ...awaiting].map(coordinateKey));
      const stored = results.filter((result) => !sent.has(coordinateKey(result.at)));
      outcome.value = {
        text: [
          stored.length > 0 || sent.size === 0
            ? saveSummary(reduceSave(new Map(), new Map(), new Map(), stored))
            : "",
          created.length > 0
            ? `Created ${names(created.map((at) => at.key))} in ${envSource}.`
            : "",
          updated.length > 0
            ? `Updated ${names(updated.map((at) => at.key))} in ${envSource}.`
            : "",
          awaiting.length > 0
            ? `${names(awaiting.map((at) => at.key))} ${awaiting.length === 1 ? "waits" : "wait"} for approval in ${envSource} before ocel can read ${awaiting.length === 1 ? "it" : "them"}.`
            : "",
          cleared > 0 ? `Removed ${plural(cleared, "group value")}.` : "",
          refused ?? "",
        ]
          .filter((part) => part !== "")
          .join(" "),
        ...((reduced.saved < results.length || refused !== null || awaiting.length > 0) && {
          tone: "error" as const,
        }),
      };
      await reveal(
        results
          .filter((result) => !result.ok && result.status === conflict)
          .map((result) => result.at),
      );
    } finally {
      saving.value = false;
    }
  }

  function toggleVariableGroup(group: string, folder: string, on: boolean): void {
    const applied = applyVariableGroup(group, folder, on, () => true);
    if (on && applied) settleOn([applied]);
  }

  function settleOn(offered: readonly Offered[]): void {
    search.value = "";
    unfilledOnly.value = false;
    const members = offered.flatMap((step) => step.members);
    for (const member of members) expand(member.at.folder);
    const first =
      offered.flatMap((step) => step.derived.missing).find((member) => members.includes(member)) ??
      members[0];
    if (first) focusing.value = coordinateKey(first.at);
  }

  function applyVariableGroup(
    group: string,
    folder: string,
    on: boolean,
    offer: (member: VariableGroupMember) => boolean,
  ): Offered | undefined {
    const current = state.value;
    if (!current) return undefined;
    const at = environment.value;
    const derived = variableGroupStateOf(current, group, folder, at, variableGroupPending());
    if (!derived) return undefined;
    const column = variableGroupColumnKey(group, folder, at);
    const switchedOn = new Set(variableGroupsOn.value);
    const removals = new Set(variableGroupRemovals.value);
    const remaining = new Map(drafts.value);
    if (on) {
      switchedOn.add(column);
      for (const member of derived.members) {
        for (const coordinate of member.coordinates) removals.delete(coordinateKey(coordinate));
      }
      variableGroupsOn.value = switchedOn;
      variableGroupRemovals.value = removals;
      const offered = derived.members.filter(offer);
      for (const member of offered) remember(member.at);
      return { derived, members: offered };
    }
    switchedOn.delete(column);
    for (const member of derived.members) {
      for (const coordinate of member.coordinates) {
        const key = coordinateKey(coordinate);
        remaining.delete(key);
        const variant = variants.value.get(key);
        if (variant?.set && !variant.reference && !variant.owner) removals.add(key);
      }
    }
    variableGroupsOn.value = switchedOn;
    variableGroupRemovals.value = removals;
    drafts.value = remaining;
    return { derived, members: [] };
  }

  function askRemoval(cells: readonly Coordinate[]): void {
    const stored = cells
      .map((at) => variants.value.get(coordinateKey(at)))
      .filter((v) => v?.set && !v.reference && !v.owner)
      .map((v) => ({ at: v!.at, version: v!.version }));
    if (stored.length === 0) return;
    removing.value = { cells: stored };
  }

  function cancelRemoval(): void {
    if (saving.value) return;
    removing.value = null;
  }

  async function confirmRemoval(): Promise<void> {
    const asked = removing.value;
    if (!asked || saving.value) return;
    saving.value = true;
    outcome.value = null;
    try {
      const results = await Promise.all(
        asked.cells.map(({ at, version }) => attempt(at, () => portOf().remove(at, version))),
      );
      await refresh();
      const reduced = applyResults(results);
      hide(results.filter((r) => r.ok).map((r) => r.at));
      outcome.value = {
        text: removeSummary(reduced),
        ...(reduced.saved < results.length && { tone: "error" as const }),
      };
      removing.value = null;
      selected.value = new Set();
    } finally {
      saving.value = false;
    }
  }

  function applyDrop(name: string, text: string, into: string): void {
    if (!ability.value.write) {
      dragTarget.value = null;
      return;
    }
    const out = applyDotenv(catalogue.value, parseDotenv(text), into);
    const added = [...extras.value];
    const known = new Set(added.map(coordinateKey));
    const next = new Map(drafts.value);
    for (const fill of out.fills) {
      if (fill.materialise && !known.has(coordinateKey(fill.at))) {
        added.push(fill.at);
        known.add(coordinateKey(fill.at));
      }
      if (fill.value === baselineOf(fill.at, baselines.value)) {
        next.delete(coordinateKey(fill.at));
      } else {
        next.set(coordinateKey(fill.at), fill.value);
      }
    }
    extras.value = added;
    drafts.value = next;
    dropped.value = { ...out, name };
    dragTarget.value = null;
    if (out.fills.length > 0) expand(into);
  }

  function importFile(file: File, into: string): void {
    void file.text().then((text) => applyDrop(file.name, text, into));
  }

  function dismissDrop(): void {
    dropped.value = null;
  }

  async function openCopy(): Promise<void> {
    const current = state.value;
    if (!current || copyLoading.value) return;
    copyLoading.value = true;
    outcome.value = null;
    try {
      const other = await portOf().other();
      const plan = planCopy(catalogue.value, current.environments, other.values);
      copying.value = {
        tier: other.tier,
        plan,
        chosen: new Set(plan.fills.map((cell) => coordinateKey(cell.at))),
        overwriting: false,
        open: new Set([""]),
        busy: false,
        error: null,
      };
    } catch (thrown) {
      outcome.value = {
        text: `Could not read the ${current.other} values: ${message(thrown)}`,
        tone: "error",
      };
    } finally {
      copyLoading.value = false;
    }
  }

  function toggleCopy(cells: readonly Coordinate[], on?: boolean): void {
    const dialog = copying.value;
    if (!dialog || dialog.busy) return;
    const next = new Set(dialog.chosen);
    for (const at of cells) {
      const key = coordinateKey(at);
      const want = on ?? !next.has(key);
      if (want) next.add(key);
      else next.delete(key);
    }
    copying.value = { ...dialog, chosen: next };
  }

  function toggleOverwriting(): void {
    const dialog = copying.value;
    if (!dialog || dialog.busy) return;
    const overwriting = !dialog.overwriting;
    const chosen = new Set(dialog.chosen);
    if (!overwriting) {
      for (const cell of dialog.plan.overwrites) chosen.delete(coordinateKey(cell.at));
    }
    copying.value = { ...dialog, overwriting, chosen };
  }

  function toggleBranch(target: string): void {
    const dialog = copying.value;
    if (!dialog) return;
    const open = new Set(dialog.open);
    if (!open.delete(target)) open.add(target);
    copying.value = { ...dialog, open };
  }

  function closeCopy(): void {
    if (copying.value?.busy) return;
    copying.value = null;
  }

  async function confirmCopy(): Promise<void> {
    const dialog = copying.value;
    if (!dialog || dialog.busy) return;
    const cells = [...dialog.plan.fills, ...dialog.plan.overwrites].filter((cell) =>
      dialog.chosen.has(coordinateKey(cell.at)),
    );
    if (cells.length === 0) return;
    copying.value = { ...dialog, busy: true, error: null };
    saving.value = true;
    try {
      const answer = await portOf().copy(
        cells.map((cell) => ({ ...cell.at, version: cell.hereVersion })),
      );
      const added = [...extras.value];
      const known = new Set(added.map(coordinateKey));
      for (const cell of cells) {
        if (cell.materialise && !known.has(coordinateKey(cell.at))) {
          added.push(cell.at);
          known.add(coordinateKey(cell.at));
        }
      }
      extras.value = added;
      await refresh();
      const results: SaveResult[] = answer.map((result) => {
        const at = { key: result.key, folder: result.folder, environment: result.environment };
        if (result.saved) return { at, ok: true };
        return {
          at,
          ok: false,
          status: result.conflict ? conflict : 0,
          message: result.error ?? "the copy failed",
        };
      });
      const reduced = applyResults(results);
      const total = results.length;
      const why: string[] = [];
      if (reduced.conflicted > 0) why.push(`${reduced.conflicted} changed here underneath you`);
      if (reduced.failed > 0) why.push(`${reduced.failed} failed`);
      outcome.value =
        reduced.saved === total
          ? { text: `Copied ${plural(total, "value")} from ${dialog.tier}.` }
          : {
              text: `Copied ${reduced.saved} of ${plural(total, "value")} from ${dialog.tier}; ${names(why)} — see the marked rows.`,
              tone: "error",
            };
      copying.value = null;
      await reveal(results.filter((r) => !r.ok && r.status === conflict).map((r) => r.at));
    } catch (thrown) {
      copying.value = { ...dialog, busy: false, error: message(thrown) };
    } finally {
      saving.value = false;
    }
  }

  function openDrawer(at: Coordinate): void {
    drawer.value = at;
    history.value = null;
    historyError.value = null;
    void portOf()
      .history(at)
      .then(
        (read) => {
          if (drawer.value && coordinateKey(drawer.value) === coordinateKey(at)) {
            history.value = read;
          }
        },
        (thrown: unknown) => {
          if (drawer.value && coordinateKey(drawer.value) === coordinateKey(at)) {
            historyError.value = message(thrown);
          }
        },
      );
  }

  function closeDrawer(): void {
    drawer.value = null;
  }

  function leave(): void {
    void sessionPort()
      ?.done()
      .catch(() => {});
    farewell.value = "Returned to the terminal. You can close this tab.";
  }

  function leaveDiscarding(): void {
    discard();
    leave();
  }

  async function resume(): Promise<void> {
    if (finishing.value || saving.value) return;
    finishing.value = true;
    finishError.value = null;
    try {
      if (dirty.value.length > 0) {
        await save();
        if (dirty.value.length > 0) {
          finishError.value =
            "Some rows did not save, so the deploy cannot resume yet; sort them out above and try again.";
          return;
        }
      }
      if (stillMissing.value.length > 0) {
        finishError.value = `The deploy still needs ${plural(stillMissing.value.length, "cell")} filled.`;
        return;
      }
      await sessionPort()?.done();
      farewell.value = "Saved. The deploy is resuming in the terminal; you can close this tab.";
    } catch (thrown) {
      finishError.value = message(thrown);
    } finally {
      finishing.value = false;
    }
  }

  async function abandon(): Promise<void> {
    if (finishing.value) return;
    finishing.value = true;
    finishError.value = null;
    try {
      await sessionPort()?.abandon();
      farewell.value =
        "Abandoned. The deploy fails in the terminal with the cells it was refused; you can close this tab.";
    } catch (thrown) {
      finishError.value = message(thrown);
    } finally {
      finishing.value = false;
    }
  }

  return {
    refresh,
    switchVariableGroup,
    load,
    toggleGroup,
    revealGroup,
    spotlighted,
    focused,
    pickEnvironment,
    setSearch,
    showUnfilled,
    toggleSelected,
    selectVisible,
    clearSelection,
    addOverride,
    setFor,
    dismiss,
    setDraft,
    discard,
    reveal,
    hide,
    toggleRevealVisible,
    revealSelected,
    hideSelected,
    copyValue,
    save,
    toggleVariableGroup,
    askRemoval,
    cancelRemoval,
    confirmRemoval,
    applyDrop,
    importFile,
    dismissDrop,
    openCopy,
    toggleCopy,
    toggleOverwriting,
    toggleBranch,
    closeCopy,
    confirmCopy,
    openDrawer,
    closeDrawer,
    leave,
    leaveDiscarding,
    resume,
    abandon,
    state,
    saving,
    farewell,
    environment,
    search,
    unfilledOnly,
    selected,
    extras,
    awaitingApproval,
    expanded,
    spotlight,
    focusing,
    drafts,
    variableGroupRemovals,
    variableGroupsOn,
    baselines,
    revealErrors,
    problems,
    outcome,
    dragTarget,
    dropped,
    removing,
    copying,
    copyLoading,
    drawer,
    history,
    historyError,
    ability,
    catalogue,
    variants,
    environments,
    dirty,
    pending,
    missing,
    unfilledLens,
    variableGroupStates,
    missingVariableGroupCells,
    variableGroupStatesHere,
    offVariableGroupColumns,
    optionalGroups,
    listing,
    visible,
    stillMissing,
    finishing,
    finishError,
    shown,
  };
}

export type VariablesStore = ReturnType<typeof createStore>;

export const main = createStore();

export const {
  refresh,
  switchVariableGroup,
  load,
  toggleGroup,
  revealGroup,
  spotlighted,
  focused,
  pickEnvironment,
  setSearch,
  showUnfilled,
  toggleSelected,
  selectVisible,
  clearSelection,
  addOverride,
  setFor,
  dismiss,
  setDraft,
  discard,
  reveal,
  hide,
  toggleRevealVisible,
  revealSelected,
  hideSelected,
  copyValue,
  save,
  toggleVariableGroup,
  askRemoval,
  cancelRemoval,
  confirmRemoval,
  applyDrop,
  importFile,
  dismissDrop,
  openCopy,
  toggleCopy,
  toggleOverwriting,
  toggleBranch,
  closeCopy,
  confirmCopy,
  openDrawer,
  closeDrawer,
  leave,
  leaveDiscarding,
  resume,
  abandon,
  state,
  saving,
  farewell,
  environment,
  search,
  unfilledOnly,
  selected,
  extras,
  awaitingApproval,
  expanded,
  spotlight,
  focusing,
  drafts,
  variableGroupRemovals,
  variableGroupsOn,
  baselines,
  revealErrors,
  problems,
  outcome,
  dragTarget,
  dropped,
  removing,
  copying,
  copyLoading,
  drawer,
  history,
  historyError,
  ability,
  catalogue,
  variants,
  environments,
  dirty,
  pending,
  missing,
  unfilledLens,
  variableGroupStates,
  missingVariableGroupCells,
  variableGroupStatesHere,
  offVariableGroupColumns,
  optionalGroups,
  listing,
  visible,
  stillMissing,
  finishing,
  finishError,
  shown,
} = main;
