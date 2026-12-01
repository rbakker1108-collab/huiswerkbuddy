import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import type { Language, Solution } from './api';

// History lives only on the student's device: one JSON index plus a small
// thumbnail per question. Nothing is uploaded or synced.

export type HistoryItem = {
  id: string;
  createdAt: number;
  language: Language;
  note?: string;
  thumbUri: string;
  solution: Solution;
};

const MAX_ITEMS = 100;
const THUMB_WIDTH = 320;

const historyDir = new Directory(Paths.document, 'history');
const indexFile = new File(Paths.document, 'history.json');

function thumbFile(id: string) {
  return new File(historyDir, `${id}.jpg`);
}

function ensureStorage() {
  if (!historyDir.exists) historyDir.create({ intermediates: true });
}

export async function loadHistory(): Promise<HistoryItem[]> {
  try {
    if (!indexFile.exists) return [];
    const items = JSON.parse(await indexFile.text());
    if (!Array.isArray(items)) return [];
    // On iOS the app container path can change between app updates, so never
    // trust a stored absolute path: rebuild it from the item id.
    return (items as HistoryItem[]).map((i) => ({ ...i, thumbUri: thumbFile(i.id).uri }));
  } catch {
    // A corrupt index shouldn't break the app; start fresh.
    return [];
  }
}

async function saveIndex(items: HistoryItem[]) {
  if (!indexFile.exists) indexFile.create();
  await indexFile.write(JSON.stringify(items));
}

function deleteThumb(item: HistoryItem) {
  try {
    const f = thumbFile(item.id);
    if (f.exists) f.delete();
  } catch {
    // Already gone; nothing to clean up.
  }
}

/** Saves a solved question and returns the updated, newest-first list. */
export async function addToHistory(
  current: HistoryItem[],
  photo: { uri: string; width: number },
  solution: Solution,
  language: Language,
  note?: string,
): Promise<HistoryItem[]> {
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
    note: note?.trim() || undefined,
    thumbUri: thumb.uri,
    solution,
  };

  const next = [item, ...current];
  next.slice(MAX_ITEMS).forEach(deleteThumb);
  const trimmed = next.slice(0, MAX_ITEMS);
  await saveIndex(trimmed);
  return trimmed;
}

export async function removeFromHistory(
  current: HistoryItem[],
  id: string,
): Promise<HistoryItem[]> {
  const item = current.find((i) => i.id === id);
  if (item) deleteThumb(item);
  const next = current.filter((i) => i.id !== id);
  await saveIndex(next);
  return next;
}

export async function clearHistory(current: HistoryItem[]): Promise<HistoryItem[]> {
  current.forEach(deleteThumb);
  await saveIndex([]);
  return [];
}
