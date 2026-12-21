// A2UI v1.0 wire format (https://a2ui.org/specification/v1.0-a2ui/), limited
// to what this project uses. Shared by the web app and the server, so it must
// stay free of DOM and React imports.
import { z } from "zod";

export const A2UI_VERSION = "1.0";

// The spec allows any UAX #31 identifier; we stick to ASCII so ids stay
// predictable in CSS, test ids and logs. Our own agent only emits snake_case.
export const Identifier = z
  .string()
  .regex(/^[A-Za-z_][A-Za-z0-9_]*$/, "must be an identifier (letters, digits and underscores)");

// "" and "/" both address the root, since A2UI uses "/" as its default path.
export const JsonPointer = z
  .string()
  .refine((p) => p === "" || (p.startsWith("/") && !/~[^01]|~$/.test(p)), "must be a JSON Pointer");

export const Binding = z.object({ "@path": JsonPointer }).strict();
export type Binding = z.infer<typeof Binding>;

export function isBinding(value: unknown): value is Binding {
  return Binding.safeParse(value).success;
}

/** A prop that is either a literal of type T or a `{ "@path" }` binding. */
export const dynamic = <T extends z.ZodType>(literal: T) => z.union([Binding, literal]);

export const TemplateChildren = z.object({ path: JsonPointer, componentId: Identifier }).strict();
export const ChildList = z.union([z.array(Identifier), TemplateChildren]);

/** The action a component carries; context values may be bound. */
export const ComponentAction = z
  .object({
    event: z
      .object({
        name: z.string().min(1),
        context: z.record(z.string(), z.unknown()).optional(),
        userMessage: z.string().optional(),
      })
      .strict(),
  })
  .strict();
export type ComponentAction = z.infer<typeof ComponentAction>;

// Props beyond the envelope are only checked loosely here; each catalog
// component checks its own props after bindings resolve, so one bad component
// can't take the rest of an update down with it.
export const Component = z
  .object({
    id: Identifier,
    component: z.string().min(1),
    children: ChildList.optional(),
    child: Identifier.optional(),
  })
  .catchall(z.unknown());
export type Component = z.infer<typeof Component>;

const SurfaceId = z.string().min(1);
const Metadata = z.record(z.string(), z.unknown()).optional();

export const CreateSurface = z
  .object({
    surfaceId: SurfaceId,
    // Optional in v1.0. The renderer treats a missing or unknown catalog as
    // CATALOG_NOT_FOUND rather than guessing one.
    catalogId: z.string().min(1).optional(),
    components: z.array(Component).optional(),
    dataModel: z.record(z.string(), z.unknown()).optional(),
    // Part of v1.0; accepted on the wire but not acted on yet.
    sendDataModel: z.boolean().optional(),
    metadata: Metadata,
  })
  .strict();

export const UpdateComponents = z
  .object({ surfaceId: SurfaceId, components: z.array(Component).min(1), metadata: Metadata })
  .strict();

// `value` is required: deleting a key takes an explicit null, so a message that
// lost its value in transit can't silently wipe data. (zod 4 treats a
// z.unknown() key as required.)
export const UpdateDataModel = z
  .object({ surfaceId: SurfaceId, path: JsonPointer.optional(), value: z.unknown(), metadata: Metadata })
  .strict();

export const DeleteSurface = z.object({ surfaceId: SurfaceId, metadata: Metadata }).strict();

const agentBodies = {
  createSurface: CreateSurface,
  updateComponents: UpdateComponents,
  updateDataModel: UpdateDataModel,
  deleteSurface: DeleteSurface,
} as const;

type AgentBodies = { [K in keyof typeof agentBodies]: z.infer<(typeof agentBodies)[K]> };

/** A message from the agent to the client that this project renders. */
export type A2uiMessage = {
  [K in keyof AgentBodies]: { version: typeof A2UI_VERSION } & { [P in K]: AgentBodies[K] };
}[keyof AgentBodies];
export type CreateSurfaceMessage = Extract<A2uiMessage, { createSurface: unknown }>;
export type UpdateComponentsMessage = Extract<A2uiMessage, { updateComponents: unknown }>;
export type UpdateDataModelMessage = Extract<A2uiMessage, { updateDataModel: unknown }>;
export type DeleteSurfaceMessage = Extract<A2uiMessage, { deleteSurface: unknown }>;

// v1.0 function-call messages. Recognised so they aren't reported as garbage,
// but not implemented yet.
export const UNSUPPORTED_ENVELOPES = ["callRendererFunction", "agentFunctionResponse"] as const;

// ---------------------------------------------------------------------------
// Client → agent

export const A2uiAction = z
  .object({
    name: z.string().min(1),
    surfaceId: SurfaceId,
    sourceComponentId: Identifier,
    timestamp: z.iso.datetime({ offset: true }),
    context: z.record(z.string(), z.unknown()),
    userMessage: z.string().optional(),
  })
  .strict();
export type A2uiAction = z.infer<typeof A2uiAction>;

export const ERROR_CODES = [
  "VALIDATION_FAILED",
  "CATALOG_NOT_FOUND",
  "UNALLOWED_PARENT",
  "UNALLOWED_CHILD",
] as const;

export const A2uiError = z
  .object({
    // Open-ended: the spec lets renderers add codes beyond the common ones.
    code: z.string().min(1),
    message: z.string(),
    surfaceId: SurfaceId,
    path: JsonPointer.optional(),
  })
  .strict();
export type A2uiError = z.infer<typeof A2uiError>;

export const ActionMessage = z.object({ version: z.literal(A2UI_VERSION), action: A2uiAction }).strict();
export const ErrorMessage = z.object({ version: z.literal(A2UI_VERSION), error: A2uiError }).strict();
export type ActionMessage = z.infer<typeof ActionMessage>;
export type ErrorMessage = z.infer<typeof ErrorMessage>;

// ---------------------------------------------------------------------------
// Parsing

export type ParseResult =
  | { ok: true; message: A2uiMessage }
  | { ok: false; error: string; reason: "invalid" | "unsupported" };

const invalid = (error: string): ParseResult => ({ ok: false, error, reason: "invalid" });

/**
 * Accepts an object or a JSON string. Never throws: anything that isn't a
 * valid v1.0 message comes back as `{ ok: false }` and must not be rendered.
 * Unsupported (function-call) messages come back with `reason: "unsupported"`
 * so callers can warn about them differently from malformed input.
 */
export function parseMessage(raw: unknown): ParseResult {
  let value = raw;
  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw);
    } catch {
      return invalid("not valid JSON");
    }
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return invalid("message must be a JSON object");

  const { version, ...rest } = value as Record<string, unknown>;
  if (version !== A2UI_VERSION) return invalid(`unsupported version ${JSON.stringify(version)}; expected "1.0"`);

  const keys = Object.keys(rest);
  if (keys.length !== 1) return invalid(`expected exactly one envelope key, got ${keys.length ? keys.join(", ") : "none"}`);
  const key = keys[0]!;

  if ((UNSUPPORTED_ENVELOPES as readonly string[]).includes(key)) {
    return { ok: false, error: `${key} is not supported yet`, reason: "unsupported" };
  }
  if (!(key in agentBodies)) return invalid(`unknown envelope "${key}"`);

  const body = agentBodies[key as keyof typeof agentBodies].safeParse(rest[key]);
  if (!body.success) return invalid(`${key}: ${z.prettifyError(body.error)}`);
  return { ok: true, message: { version: A2UI_VERSION, [key]: body.data } as A2uiMessage };
}
