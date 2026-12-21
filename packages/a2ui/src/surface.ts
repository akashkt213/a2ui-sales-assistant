// Pure, immutable surface state. Every function returns new objects and never
// mutates its inputs, so React can compare by reference and tests stay simple.
import type { A2uiMessage, Component } from "./protocol.ts";
import { isBinding } from "./protocol.ts";

export type DataModel = Record<string, unknown>;

export type Surface = {
  id: string;
  catalogId: string | undefined;
  components: Readonly<Record<string, Component>>;
  data: DataModel;
};

export type Surfaces = Readonly<Record<string, Surface>>;

export type ApplyResult = { surfaces: Surfaces; warning?: string };

// ---------------------------------------------------------------------------
// JSON Pointer

// Agent-supplied keys end up as object keys; these would reach the prototype.
const FORBIDDEN_KEYS = new Set(["__proto__", "prototype", "constructor"]);

/** Splits a pointer into unescaped segments. "" and "/" both mean the root. */
export function parsePointer(pointer: string): string[] {
  if (pointer === "" || pointer === "/") return [];
  if (!pointer.startsWith("/")) throw new Error(`invalid JSON Pointer: ${pointer}`);
  return pointer
    .slice(1)
    .split("/")
    .map((s) => s.replaceAll("~1", "/").replaceAll("~0", "~"));
}

const isIndex = (key: string) => /^(0|[1-9]\d*)$/.test(key);
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

export function getPath(data: unknown, pointer: string): unknown {
  let current: unknown = data;
  for (const key of parsePointer(pointer)) {
    if (Array.isArray(current)) {
      if (!isIndex(key)) return undefined;
      current = current[Number(key)];
    } else if (isRecord(current)) {
      if (!Object.hasOwn(current, key)) return undefined;
      current = current[key];
    } else {
      return undefined;
    }
  }
  return current;
}

/**
 * Returns a copy of `data` with `value` at `pointer`. `undefined` or `null`
 * removes the key. Missing containers are created on the way down: an array
 * when the next key is numeric, an object otherwise.
 */
export function setPath(data: DataModel, pointer: string, value: unknown): DataModel {
  const keys = parsePointer(pointer);
  if (keys.some((k) => FORBIDDEN_KEYS.has(k))) throw new Error(`forbidden key in path: ${pointer}`);
  const remove = value === undefined || value === null;
  if (keys.length === 0) {
    // The root must stay an object; anything else resets it.
    return !remove && isRecord(value) ? { ...value } : {};
  }
  return setIn(data, keys, value, remove) as DataModel;
}

function setIn(container: unknown, keys: string[], value: unknown, remove: boolean): unknown {
  const [key, ...rest] = keys as [string, ...string[]];
  const asArray = Array.isArray(container) ? container : undefined;
  const base: unknown[] | Record<string, unknown> =
    asArray ?? (isRecord(container) ? container : isIndex(key) ? [] : {});

  if (Array.isArray(base)) {
    if (!isIndex(key)) {
      // A non-numeric key under an array can't be stored; turn it into an object.
      return setIn({ ...base }, keys, value, remove);
    }
    const index = Number(key);
    const copy = [...base];
    if (rest.length === 0) {
      if (remove) copy.splice(index, 1);
      else copy[index] = value;
      return copy;
    }
    copy[index] = setIn(copy[index], rest, value, remove);
    return copy;
  }

  if (rest.length === 0) {
    if (remove) {
      if (!Object.hasOwn(base, key)) return base;
      const { [key]: _removed, ...kept } = base;
      return kept;
    }
    return { ...base, [key]: value };
  }
  return { ...base, [key]: setIn(base[key], rest, value, remove) };
}

// ---------------------------------------------------------------------------
// Messages

/** Applies one parsed message. Never throws; problems come back as a warning. */
export function applyMessage(surfaces: Surfaces, message: A2uiMessage): ApplyResult {
  if ("createSurface" in message) {
    const { surfaceId, catalogId, components = [], dataModel = {} } = message.createSurface;
    const surface: Surface = { id: surfaceId, catalogId, components: indexComponents({}, components), data: { ...dataModel } };
    const warning = surfaces[surfaceId] ? `surface "${surfaceId}" was created again and has been replaced` : undefined;
    return { surfaces: { ...surfaces, [surfaceId]: surface }, warning };
  }

  if ("deleteSurface" in message) {
    const { surfaceId } = message.deleteSurface;
    if (!surfaces[surfaceId]) return { surfaces, warning: `deleteSurface for unknown surface "${surfaceId}"` };
    const { [surfaceId]: _deleted, ...rest } = surfaces;
    return { surfaces: rest };
  }

  const surfaceId = "updateComponents" in message ? message.updateComponents.surfaceId : message.updateDataModel.surfaceId;
  const surface = surfaces[surfaceId];
  if (!surface) return { surfaces, warning: `update for unknown surface "${surfaceId}" was dropped` };

  if ("updateComponents" in message) {
    const next = { ...surface, components: indexComponents(surface.components, message.updateComponents.components) };
    return { surfaces: { ...surfaces, [surfaceId]: next } };
  }

  const { path = "/", value } = message.updateDataModel;
  try {
    const next = { ...surface, data: setPath(surface.data, path, value) };
    return { surfaces: { ...surfaces, [surfaceId]: next } };
  } catch (error) {
    return { surfaces, warning: `updateDataModel on "${surfaceId}" was dropped: ${(error as Error).message}` };
  }
}

// A later component with the same id replaces the earlier one in full.
function indexComponents(existing: Readonly<Record<string, Component>>, incoming: readonly Component[]) {
  const next: Record<string, Component> = { ...existing };
  for (const component of incoming) next[component.id] = component;
  return next;
}

export const ROOT_ID = "root";

/** Nothing is drawn until the root component exists. */
export function isReady(surface: Surface | undefined): boolean {
  return !!surface && Object.hasOwn(surface.components, ROOT_ID);
}

// ---------------------------------------------------------------------------
// Bindings

/** Marks a bound prop whose data hasn't arrived. */
export const PENDING: unique symbol = Symbol("a2ui.pending");
export type Pending = typeof PENDING;

export function resolveBound(value: unknown, data: DataModel): unknown {
  if (!isBinding(value)) return value;
  const resolved = getPath(data, value["@path"]);
  return resolved === undefined ? PENDING : resolved;
}

const ENVELOPE_KEYS = new Set(["id", "component"]);

/**
 * Resolves a component's top-level props against the surface data. Pending
 * props are left out of `resolved` and listed in `pending`, so the caller can
 * choose between a skeleton (still streaming) and rendering without them.
 */
export function resolveProps(component: Component, data: DataModel): { resolved: Record<string, unknown>; pending: string[] } {
  const resolved: Record<string, unknown> = {};
  const pending: string[] = [];
  for (const [key, raw] of Object.entries(component)) {
    if (ENVELOPE_KEYS.has(key)) continue;
    const value = resolveBound(raw, data);
    if (value === PENDING) pending.push(key);
    else resolved[key] = value;
  }
  return { resolved, pending };
}

/** Resolves bound values in an action's context; unresolved ones become null. */
export function resolveContext(context: Record<string, unknown> | undefined, data: DataModel): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, raw] of Object.entries(context ?? {})) {
    const value = resolveBound(raw, data);
    out[key] = value === PENDING ? null : value;
  }
  return out;
}
