# @ocelhq/variables-ui

## 0.2.0

### Minor Changes

- d9895c4: Show production, preview and preview's named environments side by side as columns, picked from one environments dropdown. The toolbar is that dropdown, a search field that also filters to the keys still to fill, and one Actions menu for copying between tiers, importing a .env, revealing every value and switching optional groups. `createStore` makes a store per column; `Variables` renders the columns, the bars and the panels for a set of tiers.
- d9895c4: Mark a saved value an app is not yet running with as not live, and say above the table which apps in which environments wait for a redeploy, with the command that does it. Secrets are never marked: apps read them live.

### Patch Changes

- d9895c4: Show the tier's variable source once above the table instead of in a column. Keep references and named overrides beside their values, explain that source credentials are stored in Ocel, and retain external source links in each variable's actions menu.
