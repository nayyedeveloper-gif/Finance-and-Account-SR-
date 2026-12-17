"use client";

import { create } from "zustand";
import type { FaSrUser, FaSrUserRole } from "@/modules/fa-sr/types";

export type FaSrPreviewUser = {
  id: string;
  name: string;
  email: string;
  role: FaSrUserRole;
  branch_id: string | null;
  branch_name: string | null;
};

type FaSrPreviewState = {
  previewUser: FaSrPreviewUser | null;
  startPreview: (user: FaSrUser) => void;
  exitPreview: () => void;
};

export const useFaSrPreviewStore = create<FaSrPreviewState>((set) => ({
  previewUser: null,
  startPreview: (user) =>
    set({
      previewUser: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        branch_id: user.branch_id,
        branch_name: user.branch_name,
      },
    }),
  exitPreview: () => set({ previewUser: null }),
}));
