import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import type { ChatMessage, Feedback, Language, Solution } from './api';
import type { SchoolLevel } from './settings';

// History lives only on the student's device: one JSON index plus a small
// thumbnail per question. Nothing is uploaded or synced.

export type HistoryItem = {
  id: string;
  createdAt: number;
  language: Language;
  /** School level at the time of asking; reused for follow-up questions. */
  level?: SchoolLevel | null;
  note?: string;
  thumbUri: string;
  solution: Solution;
  /** Follow-up conversation about this question. */
  chat?: ChatMessage[];
  /** Latest feedback on the student's own answer, if they had it checked. */
  check?: Feedback | null;
};

const MAX_ITEMS = 100;
const THUMB_WIDTH = 320;

const historyDir = new Directory(Paths.document, 'history');
const indexFile = new File(Paths.document, 'history.json');

// Single in-memory copy, so callers never work with a stale list.
let items: HistoryItem[] = [];
// Writes run one after another so a slow write can't overwrite a newer one.
let writeQueue: Promise<void> = Promise.resolve();

function thumbFile(id: string) {
  return new File(historyDir, `${id}.jpg`);
}

function ensureStorage() {
  if (!historyDir.exists) historyDir.create({ intermediates: true });
}

function persist(): Promise<void> {
  const snapshot = JSON.stringify(items);
  writeQueue = writeQueue
    .then(async () => {
      if (!indexFile.exists) indexFile.create();
      await indexFile.write(snapshot);
    })
    .catch((err) => console.warn('Could not write history', err));
  return writeQueue;
}

function deleteThumb(item: HistoryItem) {
  try {
    const f = thumbFile(item.id);
    if (f.exists) f.delete();
  } catch {
    // Already gone; nothing to clean up.
  }
}

export async function loadHistory(): Promise<HistoryItem[]> {
  try {
    if (!indexFile.exists) return (items = []);
    const parsed = JSON.parse(await indexFile.text());
    if (!Array.isArray(parsed)) return (items = []);
    // On iOS the app container path can change between app updates, so never
    // trust a stored absolute path: rebuild it from the item id.
    items = (parsed as HistoryItem[]).map((i) => ({ ...i, thumbUri: thumbFile(i.id).uri }));
  } catch {
    // A corrupt index shouldn't break the app; start fresh.
    items = [];
  }
  return items;
}

/** Saves a solved question; returns the new item and the updated list. */
export async function addToHistory(
  photo: { uri: string; width: number },
  solution: Solution,
  language: Language,
  level: SchoolLevel | null,
  note?: string,
  check?: Feedback | null,
): Promise<{ item: HistoryItem; items: HistoryItem[] }> {
  ensureStorage();
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  const ctx = ImageManipulator.manipulate(photo.uri);
  if (photo.width > THUMB_WIDTH) ctx.resize({ width: THUMB_WIDTH });
  const rendered = await ctx.renderAsync();
  const saved = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.7 });
  const thumb = thumbFile(id);
  await new File(saved.uri).copy(thumb);

  const item: HistoryItem = {
    id,
    createdAt: Date.now(),
    language,
    level,
    note: note?.trim() || undefined,
    thumbUri: thumb.uri,
    solution,
    check: check ?? null,
  };

  const next = [item, ...items];
  next.slice(MAX_ITEMS).forEach(deleteThumb);
  items = next.slice(0, MAX_ITEMS);
  await persist();
  return { item, items };
}

export async function updateItem(
  id: string,
  patch: Pick<HistoryItem, 'chat' | 'check'>,
): Promise<HistoryItem[]> {
  items = items.map((i) => (i.id === id ? { ...i, ...patch } : i));
  await persist();
  return items;
}

export async function removeFromHistory(id: string): Promise<HistoryItem[]> {
  const item = items.find((i) => i.id === id);
  if (item) deleteThumb(item);
  items = items.filter((i) => i.id !== id);
  await persist();
  return items;
}

export async function clearHistory(): Promise<HistoryItem[]> {
  items.forEach(deleteThumb);
  items = [];
  await persist();
  return items;
}
