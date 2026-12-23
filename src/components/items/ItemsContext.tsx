"use client";

import { createContext, useContext } from "react";
import type { Habit, HabitItem } from "@/lib/data";
import type { ISODate } from "@/lib/dates";
import type { ItemUsage } from "@/lib/items";

/**
 * The lists behind amount habits, for whichever part of the app needs them:
 * the quick controls in three places, the day editor and Manage habits.
 */
export type ItemsValue = {
  itemsByHabit: Record<string, HabitItem[]>;
  /** By item id. An item nobody logged has no row. */
  usage: Map<string, ItemUsage>;
  /** Adds a name while logging; works offline. Null when it failed. */
  addItem: (habitId: string, name: string) => Promise<HabitItem | null>;
  /** Adds several names; resolves with how many were saved. */
  addItems: (habitId: string, names: string[]) => Promise<number>;
  renameItem: (id: string, name: string) => void;
  /** Marks a book or topic finished today, or opens it again. */
  finishItem: (id: string, finished: boolean) => void;
  /** Uploads a cover for a book or topic; null takes it off. Resolves when it is done or has said why not. */
  setItemCover: (id: string, file: File | null) => Promise<void>;
  removeItem: (id: string) => void;
  /** Opens the picker for one habit and day. */
  choose: (habit: Habit, date: ISODate) => void;
};

const NONE: HabitItem[] = [];
const ItemsContext = createContext<ItemsValue | null>(null);

export const ItemsProvider = ItemsContext.Provider;

export function useItems(): ItemsValue {
  const value = useContext(ItemsContext);
  if (!value) throw new Error("useItems needs an ItemsProvider above it");
  return value;
}

/** One habit's list. The same empty array each time, so a memo on it holds. */
export function useHabitItems(habitId: string): HabitItem[] {
  return useItems().itemsByHabit[habitId] ?? NONE;
}
