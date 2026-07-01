import { create } from "zustand";
import type { Me } from "../api/types";

interface AppState {
  me: Me | null;
  setMe: (me: Me | null) => void;
}

export const useApp = create<AppState>((set) => ({
  me: null,
  setMe: (me) => set({ me }),
}));
