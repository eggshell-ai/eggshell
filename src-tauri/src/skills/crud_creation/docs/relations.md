# Self-Referencing (Hierarchical) Resources

Use a self-reference when records of one resource form a hierarchy: a product can be
top-level or belong to another product, a category can have a parent category, an
employee can report to another employee.

## Declaring it

A self-reference is a `select` field whose `resource` is the resource's own name:

```javascript
{
  name: "products",
  endpoint: "/products",
  titleField: "name",
  fields: [
    { name: "name", type: "text", label: "Name", required: true, searchable: true },
    { name: "sku", type: "text", label: "SKU", required: true, unique: true },
    {
      name: "parentId",
      type: "select",
      label: "Parent Product",
      resource: "products",
      filterable: true
    }
  ]
}
```

Pass the whole definition to `sync_schema` in one call. The referenced resource does
not need to exist beforehand, and the field can appear before or after the fields it
depends on — order inside the call does not matter. There is no need to create the
resource first and then edit it to add the parent.

## Rules

- **Keep the parent optional.** Do not set `required: true` on a self-reference:
  `sync_schema` rejects it because top-level records would have no parent.
- **Use `select`.** `type: "foreign"`, `"table"`, and `"tags"` cannot be self-references.
  `foreign` is a plain integer input (and is rejected when combined with `resource`);
  `table` is a child list; `tags` is multi-value.
- **Set `titleField`.** Parent columns and dropdowns show the title field. Without it,
  self-referencing resources fall back to their first `searchable` text-like field, and
  then to the record id.
- **Name the field after the relationship.** `parentId` (or `categoryId`) is what
  users and later edits will look for.

## What gets generated

`sync_schema` recognizes the self-reference and generates:

| Layer | Output |
|---|---|
| Frontend resource | `.resource("products")` (self references are detected at runtime) |
| Form | A parent dropdown listing records of the same resource |
| Grid/detail | A parent title column (`parentId_title`), filled by the backend |
| Backend entity | `public ?string $parentId = null;` plus a transient `public ?string $parentId_title = null;` |
| Backend relation | `#[Relation(targetEntity: self::class, titleKey: 'parentId_title')]` |
| Backend title | `getTitle()` returns the title field, so parent titles and child summaries are readable |

Pass `titleField` in the resource definition to emit it into the frontend resource; the
backend derives the same field automatically (explicit `titleField`, then the first
`searchable` text field, then `name`/`title`/`label`).

The transient `*_title` property is not an ORM column, so no migration is needed for
it. Existing projects pick up the new behavior the next time the resource is synced.

## Cycle safety

A hierarchy must never contain a cycle. Two guards are generated:

1. **Form options.** When editing a record, its own entry and every descendant are
   removed from the parent dropdown, so the UI cannot create a cycle.
2. **Save validation.** On update, the backend walks the parent chain and returns
   `422` with `{ "errors": { "parentId": ["This record cannot be its own ancestor."] } }`
   when the chain leads back to the record. Direct API calls are covered too.

## Filtering

Mark the self-reference `filterable: true` to filter the list by parent. The filter
dropdown lists the referenced records (using the same title field), not field names —
select a record to show only its direct children.

The self-link also honours option scoping: `selectableWhen` on the resource (or
`optionFilter` on the parent field) restricts which records appear in the parent
dropdown, on top of the automatic self/descendant exclusion. For example, a
chart-of-accounts marked `selectableWhen: "data.isMain === true"` only offers
main-level accounts as parents. See `docs/option_filters.md`.

Standalone report `DataTable` filters accept the same `resource` reference
(`{ name, type: "select", resource: "customers" }`) and `optionFilters`; they do not
apply `selectableWhen`. See `analytics_and_reporting/docs/reports.md`.

## Editing an existing resource

To add a parent to a resource that is already synced, use `sync_schema` operations
instead of re-emitting the whole resource:

```javascript
sync_schema({
  operations: [
    {
      action: "addField",
      resource: "products",
      field: {
        name: "parentId",
        type: "select",
        label: "Parent Product",
        resource: "products",
        filterable: true
      }
    },
    {
      action: "updateResource",
      resource: "products",
      changes: { titleField: "name" }
    }
  ]
})
```

Never hand-edit the generated entity to change the column type or to add the relation
attribute — `sync_schema` regenerates `Entity/*.php` and will overwrite the edit.

## Common mistakes

| Mistake | Result | Fix |
|---|---|---|
| `type: "foreign"` with `resource: "products"` | Rejected: self-references must use `select` | Use `type: "select"` |
| `required: true` on the parent | Rejected: roots become impossible | Remove `required` |
| No `titleField` and no searchable text field | Parent column shows ids | Add `titleField: "name"` or mark the name field `searchable: true` |
| Creating the resource, then editing it in a second call | Extra turn and a migration | Declare the self-reference in the original `sync_schema` call |
| Hand-adding `#[Relation(...)]` to the entity | Lost on the next sync | Let `sync_schema` generate it |
