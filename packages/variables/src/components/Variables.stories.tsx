import type { Meta, StoryObj } from "@storybook/react-vite";
import type { TierSource } from "../board";
import type { State } from "../model";
import { envSourced, populated, unfilled, values } from "../stories/fixtures";
import { memoryPort } from "../stories/memory-port";
import { Variables } from "./Variables";

const production: State = {
  ...populated,
  tier: "production",
  other: "preview",
  environments: [],
  matrix: {
    ...populated.matrix,
    rows: populated.matrix.rows.map((row) => ({
      ...row,
      cells: row.cells.map(({ overrides: _, ...cell }) => cell),
    })),
  },
};

const tier = (state: State): TierSource => ({
  tier: state.tier,
  state,
  port: memoryPort(state, { values }),
});

const blocked: TierSource = {
  tier: "production",
  state: null,
  blocked: (
    <div className="px-4 py-3 text-sm">
      <span className="font-medium">Production: the connector isn’t answering</span>{" "}
      <span className="text-muted-foreground">
        The console shows these values again once it answers.
      </span>
    </div>
  ),
};

const meta = {
  title: "Variables/Environments",
  component: Variables,
  args: { sources: [tier(production), tier(populated)] },
} satisfies Meta<typeof Variables>;

export default meta;

type Story = StoryObj<typeof meta>;

export const AllEnvironments: Story = {};

export const OneTier: Story = {
  args: { selection: ["preview"] },
};

export const WithPreviewEnvironment: Story = {
  args: { selection: ["production", "preview", "preview/pr-12"] },
};

export const ManyColumns: Story = {
  args: { selection: ["production", "preview", "preview/pr-12", "preview/pr-15"] },
};

export const OneTierUnavailable: Story = {
  args: { sources: [blocked, tier(populated)] },
};

export const EnvSource: Story = {
  args: { sources: [tier(production), tier(envSourced)] },
};

export const PreviewNeverDeployed: Story = {
  args: {
    sources: [tier(production), { tier: "preview", state: null, absent: "never deployed" }],
  },
};

export const Unfilled: Story = {
  args: {
    sources: [
      tier({ ...unfilled, tier: "production", other: "preview", environments: [] }),
      tier(unfilled),
    ],
  },
};

export const Unclassified: Story = {
  args: {
    sources: [
      tier({
        ...populated,
        matrix: {
          ...populated.matrix,
          rows: populated.matrix.rows.map((row) => ({ ...row, unclassified: true as const })),
        },
      }),
    ],
  },
};
