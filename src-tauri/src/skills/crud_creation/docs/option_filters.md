# Option Filters (Restricting What a Link Can Select)

A `select`/`tags` field that references another resource offers how to restrict
which records can be picked. Use it when some records must not be linked:

- Only **variant** products may be used in sales; parent products may not.
- Only **main-level** chart-of-accounts are usable in vouchers; child accounts may not.
  The same restriction applies to the COA self-link (parent account), so a parent
  dropdown also lists main-level accounts only.

## Declaring it

### Resource default (`selectableWhen`)

Put `selectableWhen` on the referenced resource. It applies to **every** field that
references that resource, including its own self-link.

```javascript
{
  name: "accounts",
  endpoint: "/accounts",
  titleField: "name",
  selectableWhen: "data.isMain === true",
  fields: [
    { name: "name", type: "text", label: "Name", required: true, searchable: true },
    { name: "isMain", type: "boolean", label: "Main Level" },
    // Self-link: only main-level accounts appear as parents.
    { name: "parentId", type: "select", label: "Parent Account", resource: "accounts" }
  ]
}
```

### Field override (`optionFilter`)

Set `optionFilter` on a specific field to override the resource default. The
predicate receives each referenced record as `data`:

```javascript
{
  name: "sale_items",
  endpoint: "/sale_items",
  fields: [
    {
      name: "productId",
      type: "select",
      label: "Product",
      required: true,
      resource: "products",
      optionFilter: "data.isVariant === true"
    }
  ]
}
```

### Server-side prefilter (`optionFilters`)

`optionFilters` is sent to the referenced resource's list endpoint as the existing
`filters` query parameter, so fewer rows are transferred. Keys must be **real
columns** on the referenced resource (associations are ignored by the backend).
The `optionFilter` predicate runs on top of the returned rows.

```javascript
{
  name: "accountId",
  type: "select",
  label: "Account",
  resource: "accounts",
  optionFilters: { isMain: true },
  optionFilter: "data.isMain === true"
}
```

## Precedence and behaviour

1. Rows are fetched (narrowed by `optionFilters` when present).
2. Self-link cycle exclusion removes the edited record and its descendants.
3. `optionFilter` is applied; when the field has none, the referenced resource's
   `selectableWhen` is used. A field predicate **overrides** the resource default.
4. When editing a record whose current value is filtered out, that record is still
   added so the existing value and label are not lost.

The filter is applied consistently in create/edit forms, child-table line items,
row-action forms, and the list filter dropdown.

A predicate that throws (e.g. a typo) is ignored for that field and logged with
`console.warn`, so a mistake does not empty every dropdown.

## This is UI scoping, not authorization

Option filters only control what the dropdown offers. The API still accepts any id.
If a link must be rejected on save, add a validation hook that checks the same rule
(see `docs/validation.md`) and mirror it in the frontend hook.

## Common mistakes

| Mistake | Result | Fix |
|---|---|---|
| `optionFilter` on a static-options select or a text field | Rejected by `sync_schema` | Only resource-backed `select`/`tags` support it |
| `optionFilters` on an association column | Filter is skipped by the backend | Filter that relationship with `optionFilter` instead |
| Empty `optionFilter` / `selectableWhen` string | Rejected by `sync_schema` | Remove it or provide a predicate |
| Assuming the backend enforces the rule | Direct API calls can still link invalid rows | Add a validation hook |
