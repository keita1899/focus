type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type RecordValue = { [key: string]: Json };

export type StateChange = { key: string; before: Json; after: Json };

function isRecord(value: Json | undefined): value is RecordValue {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function equal(left: Json | undefined, right: Json | undefined): boolean {
  if (left === right) return true;
  if (Array.isArray(left) && Array.isArray(right)) {
    return left.length === right.length && left.every((entry, index) => equal(entry, right[index]));
  }
  if (!isRecord(left) || !isRecord(right)) return false;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every((key) => equal(left[key], right[key]));
}

export function getStateChanges(before: RecordValue, after: RecordValue): StateChange[] {
  return Object.keys(after).flatMap((key) => equal(before[key], after[key]) ? [] : [{ key, before: before[key] ?? null, after: after[key] }]);
}

export class StateConflict extends Error {}

function mergeValue(before: Json | undefined, after: Json | undefined, current: Json | undefined): Json | undefined {
  if (equal(before, after) || equal(after, current)) return current;
  if (equal(before, current)) return after;
  if (isRecord(before) && isRecord(after) && isRecord(current)) {
    const entries = Object.entries(current);
    const merged = new Map(entries);
    for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
      const value = mergeValue(Object.hasOwn(before, key) ? before[key] : undefined,
        Object.hasOwn(after, key) ? after[key] : undefined, merged.get(key));
      if (value === undefined) merged.delete(key);
      else merged.set(key, value);
    }
    return Object.fromEntries(merged);
  }
  if (Array.isArray(before) && Array.isArray(after) && Array.isArray(current)) {
    return mergeList(before, after, current);
  }
  throw new StateConflict();
}

function mergeList(before: Json[], after: Json[], current: Json[]): Json[] {
  const lists = [before, after, current];
  const identity = ["id", "date", "createdAt", "month"].find((key) => lists.every((list) => {
    const ids = list.map((entry) => isRecord(entry) ? entry[key] : undefined);
    return ids.every((id) => (typeof id === "string" && id.length > 0) || typeof id === "number") && new Set(ids).size === ids.length;
  }));
  if (!identity) throw new StateConflict();

  const [base, proposed, saved] = lists.map((list) =>
    new Map(list.map((entry) => [(entry as RecordValue)[identity] as string | number, entry])));
  const merged = new Map(saved);
  for (const id of new Set([...base.keys(), ...proposed.keys()])) {
    const value = mergeValue(base.get(id), proposed.get(id), saved.get(id));
    if (value === undefined) merged.delete(id);
    else merged.set(id, value);
  }

  const shared = (list: Map<string | number, Json>) => [...list.keys()].filter((key) => base.has(key) && proposed.has(key) && saved.has(key));
  const baseOrder = shared(base);
  const proposedOrder = shared(proposed);
  const savedOrder = shared(saved);
  const reorders = !equal(baseOrder, proposedOrder);
  if (reorders && !equal(baseOrder, savedOrder) && !equal(proposedOrder, savedOrder)) throw new StateConflict();

  const primary = reorders ? proposed : saved;
  const secondary = reorders ? saved : proposed;
  const order = [...primary.keys()].filter((id) => merged.has(id));
  let previousIndex = -1;
  for (const id of secondary.keys()) {
    if (!merged.has(id)) continue;
    const existingIndex = order.indexOf(id);
    if (existingIndex >= 0) previousIndex = existingIndex;
    else {
      previousIndex += 1;
      order.splice(previousIndex, 0, id);
    }
  }
  return order.map((id) => merged.get(id)!);
}

export function applyStateChanges(state: RecordValue, changes: StateChange[]): RecordValue {
  const next = new Map(Object.entries(state));
  for (const { key, before, after } of changes) {
    // Older states may omit fields that the client fills with defaults when loading.
    const value = mergeValue(before, after, next.has(key) ? next.get(key) : before);
    if (value !== undefined) next.set(key, value);
  }
  return Object.fromEntries(next);
}
