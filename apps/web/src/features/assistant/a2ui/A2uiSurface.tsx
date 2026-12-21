// Renders one A2UI surface from our own pure surface state. Every node goes
// through the same gate: sent? in the catalog? data ready? props valid? Only
// then does its catalog view render, inside its own error boundary, so one
// bad part of an answer never takes the rest down with it.
import { Component, createContext, useContext, useEffect, useRef, type ErrorInfo, type ReactNode } from "react";
import {
  CATALOG_ID,
  ROOT_ID,
  catalogSchemas,
  isCatalogComponent,
  isReady,
  resolveContext,
  resolveProps,
  type A2uiAction,
  type A2uiError,
  type ComponentAction,
  type Surface,
} from "@brightleaf/a2ui";
import { Skeleton as SkeletonBlock } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { catalogViews, skeletonHeight, type ViewArgs } from "./catalog";

export const FALLBACK_TEXT = "This part of the answer can't be shown here.";
const MAX_DEPTH = 24;

export function warn(...args: unknown[]) {
  if (import.meta.env.DEV) console.warn("[a2ui]", ...args);
}

type SurfaceContext = {
  surface: Surface;
  streaming: boolean;
  busy: boolean;
  emit: (action: ComponentAction, sourceComponentId: string) => void;
  report: (error: A2uiError) => void;
};

const Ctx = createContext<SurfaceContext | null>(null);

export type A2uiSurfaceProps = {
  surface: Surface;
  /** While true, missing parts show as skeletons; afterwards as fallbacks. */
  streaming: boolean;
  /** Disables buttons and chips while an answer is running. */
  busy?: boolean;
  onAction: (action: A2uiAction) => void;
  onError: (error: A2uiError) => void;
};

export function A2uiSurface({ surface, streaming, busy = false, onAction, onError }: A2uiSurfaceProps) {
  // StrictMode and re-renders would report the same problem many times.
  const reported = useRef(new Set<string>());
  const report = (error: A2uiError) => {
    const key = `${error.code}:${error.path ?? ""}:${error.message}`;
    if (reported.current.has(key)) return;
    reported.current.add(key);
    onError(error);
  };

  if (surface.catalogId !== CATALOG_ID) {
    return (
      <Fallback
        error={{ code: "CATALOG_NOT_FOUND", message: `unknown catalog ${JSON.stringify(surface.catalogId ?? null)}`, surfaceId: surface.id }}
        report={report}
      />
    );
  }
  // Nothing is drawn until the root exists.
  if (!isReady(surface)) return null;

  const emit = (action: ComponentAction, sourceComponentId: string) => {
    const { name, context, userMessage } = action.event;
    onAction({
      name,
      surfaceId: surface.id,
      sourceComponentId,
      timestamp: new Date().toISOString(),
      context: resolveContext(context, surface.data),
      ...(userMessage ? { userMessage } : {}),
    });
  };

  return (
    <Ctx.Provider value={{ surface, streaming, busy, emit, report }}>
      <div className="a2ui-surface" data-surface-id={surface.id}>
        <A2uiNode id={ROOT_ID} ancestors={[]} />
      </div>
    </Ctx.Provider>
  );
}

/**
 * One node, inside its own error boundary. The boundary wraps the checks as
 * well as the view, so even a failure while reading the node's data stays
 * contained. New data or a new version of the component clears it.
 */
function A2uiNode({ id, ancestors }: { id: string; ancestors: readonly string[] }) {
  const { surface } = useContext(Ctx)!;
  return (
    <NodeBoundary id={id} resetKeys={[surface.components[id], surface.data]}>
      <NodeContent id={id} ancestors={ancestors} />
    </NodeBoundary>
  );
}

function NodeContent({ id, ancestors }: { id: string; ancestors: readonly string[] }) {
  const ctx = useContext(Ctx)!;
  const { surface, streaming } = ctx;

  if (ancestors.includes(id) || ancestors.length >= MAX_DEPTH) {
    return <Fallback reason={`'${id}' would loop (path ${[...ancestors, id].join(" → ")})`} />;
  }

  const component = surface.components[id];
  if (!component) {
    return streaming ? <Skeleton /> : <Fallback reason={`'${id}' was referenced but never sent`} />;
  }
  const type = component.component;
  if (!isCatalogComponent(type)) return <Fallback reason={`'${id}' has type '${type}', which isn't in the catalog`} />;

  const { resolved, pending } = resolveProps(component, surface.data);
  if (pending.length > 0 && streaming) return <Skeleton type={type} />;

  const parsed = catalogSchemas[type].safeParse(resolved);
  if (!parsed.success) {
    // Data that never arrived isn't the agent sending something wrong:
    // render the gap plainly rather than as a failure.
    const onlyMissing = parsed.error.issues.every((issue) => issue.path.length === 1 && pending.includes(String(issue.path[0])));
    if (onlyMissing) return <p className="a2ui-muted text-sm text-muted-foreground">No data.</p>;
    return (
      <Fallback
        error={{ code: "VALIDATION_FAILED", message: `${type} '${id}': ${parsed.error.issues.map((i) => `${i.path.join(".") || "(props)"}: ${i.message}`).join("; ")}`, surfaceId: surface.id, path: `/components/${id}` }}
      />
    );
  }

  const View = catalogViews[type] as (args: ViewArgs<unknown>) => ReactNode;
  const childAncestors = [...ancestors, id];
  const renderChild = (childId: string) => <A2uiNode id={childId} ancestors={childAncestors} />;

  return <View id={id} props={parsed.data} renderChild={renderChild} emit={(action) => ctx.emit(action, id)} busy={ctx.busy} />;
}

function Skeleton({ type }: { type?: string }) {
  return <SkeletonBlock data-testid="a2ui-skeleton" data-type={type ?? "pending"} className={cn("w-full rounded-lg", skeletonHeight(type))} />;
}

/**
 * What the user sees for any part that can't be drawn. Details go to the
 * console in development; an `error` also goes to onError.
 */
function Fallback({ reason, error, report }: { reason?: string; error?: A2uiError; report?: (e: A2uiError) => void }) {
  const ctx = useContext(Ctx);
  const send = report ?? ctx?.report;
  const detail = reason ?? error?.message;
  useEffect(() => {
    warn(detail);
    if (error && send) send(error);
    // Report once per distinct problem; `send` dedupes repeated reports.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail]);
  return (
    <div role="note" className="a2ui-fallback rounded-lg border border-dashed px-3 py-2 text-sm text-muted-foreground">
      {FALLBACK_TEXT}
    </div>
  );
}

type BoundaryProps = { id: string; resetKeys: readonly unknown[]; children: ReactNode };
type BoundaryState = { failed: boolean; resetKeys: readonly unknown[] };

/** Contains a render error to its node; new data for the surface clears it. */
class NodeBoundary extends Component<BoundaryProps, BoundaryState> {
  override state: BoundaryState = { failed: false, resetKeys: this.props.resetKeys };

  static getDerivedStateFromError(): Partial<BoundaryState> {
    return { failed: true };
  }

  static getDerivedStateFromProps(props: BoundaryProps, state: BoundaryState): Partial<BoundaryState> | null {
    const changed = props.resetKeys.some((key, i) => key !== state.resetKeys[i]);
    return changed ? { failed: false, resetKeys: props.resetKeys } : null;
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    warn(`'${this.props.id}' threw while rendering:`, error, info.componentStack);
  }

  override render() {
    return this.state.failed ? <Fallback reason={`'${this.props.id}' threw while rendering`} /> : this.props.children;
  }
}
