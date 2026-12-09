import type { FieldConfig, Resource } from '../types/resource';

export interface ResourceOption {
  label: string;
  value: any;
}

/** Field used for the option label, falling back to the conventional keys. */
export const resourceTitleField = (resource?: Resource | any): string | undefined =>
  resource && typeof resource === 'object' ? resource.titleField : undefined;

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

/** Fetches every record of a referenced resource (empty list when it has no service). */
export const loadResourceRecords = async (resource?: Resource | any): Promise<any[]> => {
  const service = resource?.service;
  if (!service) return [];
  if (typeof service.list === 'function') {
    const data = await service.list();
    return Array.isArray(data) ? data : [];
  }
  if (typeof service.query === 'function') {
    const data = await service.query();
    return Array.isArray(data) ? data : [];
  }
  return [];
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
  const referenced = field.resource;
  return Boolean(referenced && typeof referenced === 'object' && referenced.name === resourceName);
};
