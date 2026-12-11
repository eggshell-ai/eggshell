import type { FieldConfig, Resource } from '../types/resource';
import { resolveResource } from './defineResource';

export interface ResourceOption {
  label: string;
  value: any;
}

/**
 * Resolves a resource reference to its definition.
 *
 * `defineResource` fields hold the resolved resource, while fields declared as
 * plain JSON (e.g. inside a row-action `form` or `openForm` config) keep
 * `resource` as a resource name. Both shapes are supported so option loading
 * behaves the same in every form.
 */
const asResource = (resource?: Resource | any): Resource | any =>
  typeof resource === 'string' ? resolveResource(resource) : resource;

/** Field used for the option label, falling back to the conventional keys. */
export const resourceTitleField = (resource?: Resource | any): string | undefined => {
  const target = asResource(resource);
  return target && typeof target === 'object' ? target.titleField : undefined;
};

const labelOf = (item: any, resource?: Resource | any): any => {
  if (!item || typeof item !== 'object') return item;
  const titleField = resourceTitleField(resource);
  if (titleField && item[titleField] !== undefined && item[titleField] !== null && item[titleField] !== '') {
    return item[titleField];
  }
  return item.name ?? item.label ?? item.title ?? item.id ?? item.value;
};

/** Maps records from a referenced resource to `<Select>` options. */
export const toResourceOptions = (items: any[], resource?: Resource | any): ResourceOption[] =>
  (Array.isArray(items) ? items : []).map((item) => ({
    label: String(labelOf(item, resource) ?? item?.id ?? ''),
    value: item?.id ?? item?.value ?? item,
  }));

/** Request config that narrows a resource fetch with `optionFilters`. */
const optionFilterConfig = (filters?: Record<string, any>) =>
  filters && Object.keys(filters).length > 0 ? { params: { filters } } : undefined;

/** Fetches every record of a referenced resource (empty list when it has no service). */
export const loadResourceRecords = async (
  resource?: Resource | any,
  filters?: Record<string, any>
): Promise<any[]> => {
  const service = asResource(resource)?.service;
  if (!service) return [];
  const config = optionFilterConfig(filters);
  if (typeof service.list === 'function') {
    const data = await service.list(config);
    return Array.isArray(data) ? data : [];
  }
  if (typeof service.query === 'function') {
    const data = await service.query(config);
    return Array.isArray(data) ? data : [];
  }
  return [];
};

/** Fetches a single record of a referenced resource (undefined when unavailable). */
export const loadResourceRecord = async (
  resource?: Resource | any,
  id?: any
): Promise<any | undefined> => {
  const service = asResource(resource)?.service;
  if (!service || typeof service.get !== 'function') return undefined;
  if (id === undefined || id === null || id === '') return undefined;
  try {
    return await service.get(id);
  } catch (error) {
    console.warn('[resourceOptions] Could not load the current selection:', error);
    return undefined;
  }
};

/**
 * Predicate deciding which records may be selected: the field's `optionFilter`,
 * else the referenced resource's `selectableWhen`.
 */
export const optionFilterOf = (field: FieldConfig): string => {
  const explicit = typeof field.optionFilter === 'string' ? field.optionFilter.trim() : '';
  if (explicit) return explicit;

  const resource = asResource(field.resource);
  const fallback =
    resource && typeof resource === 'object' ? resource.selectableWhen : undefined;
  return typeof fallback === 'string' ? fallback.trim() : '';
};

/**
 * Drops records the option predicate rejects.
 *
 * The predicate is evaluated with `data` bound to the record, mirroring
 * `displayRules`/`computeExpression`. A record whose predicate throws is kept so
 * a typo hides nothing unexpectedly; the failure is logged once per field.
 */
const warnedOptionFilters = new Set<string>();

export const filterSelectableRecords = (items: any[], field: FieldConfig): any[] => {
  const list = Array.isArray(items) ? items : [];
  const expression = optionFilterOf(field);
  if (!expression) return list;

  return list.filter((record) => {
    const data = record;
    try {
      // eslint-disable-next-line no-eval
      return Boolean(eval(expression));
    } catch (error) {
      if (!warnedOptionFilters.has(field.name)) {
        warnedOptionFilters.add(field.name);
        console.warn(
          `[resourceOptions] optionFilter for "${field.name}" failed and is ignored:`,
          error
        );
      }
      return true;
    }
  });
};

/**
 * Ids of every record below `rootId` in a self-referencing hierarchy.
 *
 * Used to keep a parent dropdown from offering the record itself or one of its
 * descendants, which would create a cycle.
 */
export const collectDescendantIds = (
  items: any[],
  parentField: string,
  rootId: any
): Set<string> => {
  const descendants = new Set<string>();
  if (rootId === undefined || rootId === null) return descendants;

  const rootKey = String(rootId);
  const childrenOf = new Map<string, any[]>();
  for (const item of Array.isArray(items) ? items : []) {
    const parent = item?.[parentField];
    if (parent === undefined || parent === null || parent === '') continue;
    const key = String(parent);
    const bucket = childrenOf.get(key);
    if (bucket) {
      bucket.push(item);
    } else {
      childrenOf.set(key, [item]);
    }
  }

  const queue = [rootKey];
  while (queue.length > 0) {
    const current = queue.shift() as string;
    for (const child of childrenOf.get(current) ?? []) {
      const id = child?.id;
      if (id === undefined || id === null) continue;
      const key = String(id);
      if (key === rootKey || descendants.has(key)) continue;
      descendants.add(key);
      queue.push(key);
    }
  }

  return descendants;
};

/** True when a field points back at the resource that owns it. */
export const isSelfReference = (field: FieldConfig, resourceName?: string): boolean => {
  if (field.selfReference) return true;
  if (!resourceName) return false;
  const referenced = asResource(field.resource);
  return Boolean(referenced && typeof referenced === 'object' && referenced.name === resourceName);
};
