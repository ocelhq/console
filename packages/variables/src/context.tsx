"use no memo";

import { createContext, type ReactNode, useContext } from "react";
import { main, type VariablesStore } from "./store";

const StoreContext = createContext<VariablesStore>(main);

export function StoreProvider({ store, children }: { store: VariablesStore; children: ReactNode }) {
  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;
}

export function useStore(): VariablesStore {
  return useContext(StoreContext);
}
