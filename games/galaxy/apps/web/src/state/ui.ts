import type { ChatChannel } from '@galaxy/shared';
import { create } from 'zustand';

/** Global UI state that is not server data (TanStack Query owns that). */
type UiState = {
  /** Set when any API call answers 503 maintenance. */
  maintenance: boolean;
  setMaintenance: (on: boolean) => void;
  /** Set when any API call answers 503 queue: the game is full and the waiting room replaces it until the turn. */
  queued: boolean;
  setQueued: (on: boolean) => void;
  /** Run screens mounted now (solo or group): the waiting room waits until they close, so no run is thrown away. */
  runs: number;
  enterRun: () => void;
  leaveRun: () => void;
  /** The chat sheet and the channel it shows, or null when it is closed (M5b-2). */
  chat: ChatChannel | null;
  openChat: (channel: ChatChannel) => void;
  closeChat: () => void;
  /** The friends sheet (plan phase 3); it and the chat share the right side, so opening one closes the other. */
  friends: boolean;
  openFriends: () => void;
  closeFriends: () => void;
};

export const useUi = create<UiState>((set) => ({
  maintenance: false,
  setMaintenance: (on) => set({ maintenance: on }),
  queued: false,
  setQueued: (on) => set({ queued: on }),
  runs: 0,
  enterRun: () => set((s) => ({ runs: s.runs + 1 })),
  leaveRun: () => set((s) => ({ runs: Math.max(0, s.runs - 1) })),
  chat: null,
  openChat: (channel) => set({ chat: channel, friends: false }),
  closeChat: () => set({ chat: null }),
  friends: false,
  openFriends: () => set({ friends: true, chat: null }),
  closeFriends: () => set({ friends: false }),
}));
