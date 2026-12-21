# Resource (CRUD) System

The generated admin-panel apps are **resource-driven**: a declarative resource
definition drives tables, forms, filters, validation, permissions, and row
actions. Most CRUD is expressed declaratively rather than hand-coded.

## Where it lives

| Concern | Location |
|---|---|
| Resource/field types | `templates/admin-panel/src/types/resource.ts` |
| `defineResource` | `templates/admin-panel/src/utils/defineResource.ts` |
| Field builder (`field.*`) | `templates/admin-panel/src/utils/field.ts` |
| REST service factory | `templates/admin-panel/src/api/createCrudService.ts` |
| Validation | `templates/admin-panel/src/utils/validation.ts`, `resourceValidationHooks.ts` |
| Generic CRUD page | `templates/admin-panel/src/components/resources/ResourcePage.tsx` |
| Form rendering | `components/resources/ResourceForm.tsx`, `FormField.tsx`, `FilterField.tsx`, `ViewField.tsx` |
| Grid + popups | `components/crud/ResourceGrid.tsx`, `DataTable.tsx`, `ActionFormModal.tsx` |
| Code generation | `src-tauri/src/tools/sync_schema.rs` |
| Schema read | `src-tauri/src/tools/read_schema.rs` |
| Backend base | `templates/backend/src/Resource/` (`ResourceController`, `ResourceEntity`) |

## Defining a resource (frontend)

```ts
import defineResource from '../utils/defineResource';
import field from '../utils/field';

export default defineResource({
  name: 'products',
  endpoint: '/products',            // or `service:` for a custom service
  permissions: { view: 'products.view', create: 'products.create',
                 edit: 'products.edit', delete: 'products.delete' },
  fields: [
    field.text('name').label('Name').table().form().required().searchable(),
    field.number('price').label('Price').min(0).required(),
    field.select('status').options({ active: 'Active', archived: 'Archived' }),
  ],
  actions: [ /* see "Row actions" below */ ],
});
```

- `defineResource` maps each builder through `field.config()`, lazily resolves
  string-named `resource` references to `../resources/<name>`, resolves `actions`,
  and returns a typed `Resource<T>`. If no `service` is given, it creates one from
  `endpoint` via `createCrudService`.
- The `field.*` builder is chainable: `label`, `resource`, `table`, `form`,
  `detail`, `filterable`, `required`, `minSize`/`maxSize`, `options`,
  `visibleWhen`, `min`/`max`/`scale`/`precision`/`integer`, `compute`,
  `computeExpression`, `sqlExpression`, `transforms`, `displayRules`, `lookup`,
  and validation `messages`.

### Field/behaviour defaults

`table`, `form`, and `detail` default to **true**; `filterable`, `searchable`,
`sortable`, `required`, and `unique` default to **false**. Enable explicitly when
needed.

## Consuming a resource (frontend)

`ResourcePage` is the generic CRUD page:

- begins with `'use client';`, takes `{ resource }`;
- checks permissions via `authService.hasPermission(...)` for view/create/edit/delete;
- renders the grid (`ResourceGrid`), add/edit forms (`ResourceForm`), filters
  (`ResourceFilterForm`), the detail view (`ViewField`), delete confirmation,
  and record counts;
- delegates data access to `resource.service.*`.

A page is typically just:

```tsx
'use client';
import ResourcePage from '@/components/resources/ResourcePage';
import productsResource from '@/resources/products';
export default function ProductsPage() {
  return <ResourcePage resource={productsResource} />;
}
```

## Row actions

Actions are declared on the resource `actions` array and rendered in the grid's
actions column. Each action supports `permission`, a label, `confirm`, and one
of:

- **Label** — exactly one of `label` (static string, rendered as-is) or
  `labelExpression` (per-row JavaScript; falsy hides the button). `labelExpression`
  wins when both are present.
- **Path action** — `actionExpression` evaluates to a path appended to
  `<endpoint>/<record.id>` and POSTs (e.g. `/contacted` → `POST /api/leads/42/contacted`).
- **Handler action** — `handler` runs custom JavaScript with an injected helper
  API (`data`/`record`, `api`, `message`, `modal`, `refresh`, `openForm`, `close`,
  `values`).
- **Form action** — `form` opens a reusable dialog (`ActionFormModal`) built from
  a `fields` list and submits to a custom endpoint (`{id}` supported), then
  refreshes the grid.

The supported keys are an allow-list
(`ACTION_KEYS`: `permission`, `actionExpression`, `labelExpression`, `label`,
`confirm`, `handler`, `form`). Unknown keys (`title`, `icon`, `onClick`, ...) are
dropped, which hides the button with no error, so `sync_schema`'s
`validate_actions()` rejects them and the `resource-actions` `lint_code` check
flags them in hand-written files.

Frontend visibility is **not** authorization — backend routes must re-check
permission and record state.

## Self-referencing (hierarchical) resources

A resource can point at itself (`type: "select"` + `resource: "<same resource>"`,
e.g. a `parentId` on `products`). `sync_schema` detects this and generates, in the PHP
entity, `#[Relation(targetEntity: self::class, titleKey: "<field>_title")]` and a
transient `<field>_title` property. `ResourceController::loadRelationTitles()` fills
the title, and `validateRelationCycles()` rejects ancestors on update (422). The parent
stays optional — `required: true` is rejected. `titleField` on the resource (or the
first `searchable` text field) backs `getTitle()`. The frontend detects the self
reference at runtime and drops the edited record and its descendants from the parent
dropdown. See the `crud_creation` runtime skill's `docs/relations.md`.

### Option filters (which records a link may select)

`selectableWhen` on a referenced resource (JS predicate over each record, e.g.
`"data.isMain === true"`) restricts every link pointing at it, including its
self-link. A field's `optionFilter` overrides it, and optional `optionFilters`
narrow the fetch through the backend's existing `?filters[...]` index support.
Filtering runs in `resourceOptions.ts` (`filterSelectableRecords`) and is applied in
`FormField.tsx` (forms, tags, child tables, action modals) and `FilterField.tsx`,
keeping the edited record's current value visible even when it no longer matches.
It is UI scoping only — backend enforcement remains a validation hook. See the
`crud_creation` runtime skill's `docs/option_filters.md`.

## Schema-driven generation (`sync_schema`)

`SyncSchemaTool` (`src-tauri/src/tools/sync_schema.rs`) turns a schema
description into real code:

- For each resource it writes `frontend/src/resources/<name>.ts` (via
  `frontend_code()` → `field_js()` / `actions_js()` / `action_form_js()`) and
  `backend/src/Entity/<Class>.php` (via `backend_code()`).
- Actions (including handler/form fields) are serialized back into the generated
  TS, so **declare actions through `sync_schema`** rather than hand-editing
  generated files (manual edits are overwritten on the next sync).
- In addition to full `resources` definitions, `sync_schema` accepts an
  `operations` array for incremental edits to existing resources: `addField`,
  `updateField` (with optional `rename`), `removeField`, `moveField`,
  `updateResource`, and `removeResource`. Operations are applied in order to the
  schema read from disk, only affected resources are regenerated, and a `null`
  value in `changes` removes a property. See `apply_operation()`.
- It runs migrations after generation (only when at least one resource was
  created, replaced, or edited).
- `read_schema` reads the written schema JSON (`schema_file_path`).
- Persistence helpers: `read_schema_resources()` / `write_schema_resources()`;
  `save_schemas()` is retained as a merge convenience.

Relevant helpers: `pascal()`, `singular()`, `php_type()`, `save_schemas()`.

## Validation

- Declarative field rules (required/unique/email/phone/min/max/options) are built
  into the schema.
- Custom cross-field rules use mirrored hooks: backend
  `Resource/Hooks/<resource>/XxxHook.php` (`ValidatesResource`) and frontend
  `resources/hooks/<resource>/xxxHook.ts`, registered in
  `resources/hooks/index.ts`. Both must implement the same logical rule.

## Related documentation

The agent-facing instructions for building resources live in Eggshell's runtime
skills `crud_creation` (with `row_actions` and `custom_ui` documents) under
`src-tauri/src/skills/`. See [`skill-system.md`](./skill-system.md).
