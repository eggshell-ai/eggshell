import { Resource, FieldConfig, Field, ResourceAction } from '../types/resource';
import { createCrudService } from '../api/createCrudService';

/**
 * Resources registered by `defineResource`, keyed by resource name.
 *
 * String-named `resource` references are resolved from this registry first so
 * self-referencing (and mutually referencing) resources work regardless of
 * module load order; `require` stays as a fallback for resources that have not
 * been registered yet.
 */
const resourceRegistry: Record<string, any> = {};

/**
 * defineResource utility function
 * Converts the given object and returns the resource
 * If endpoint is provided instead of service, a CRUD service will be auto-generated
 */
export function defineResource<T = any>(config: {
  name: string;
  service?: any;
  endpoint?: string;
  fields: Field[];
  permissions: {
    create: string,
    edit: string,
    view: string,
    delete: string,
  };
  actions?: ResourceAction[];
  titleField?: string;
  selectableWhen?: string;
}): Resource<T> {
  const service = config.service || (config.endpoint ? createCrudService<T>(config.endpoint) : undefined);
  
  if (!service) {
    throw new Error('Either service or endpoint must be provided');
  }

  const resource: Resource<T> = {
    name: config.name,
    service,
    fields: config.fields.map(field => {
      const fieldConfig = field.config();
      if (typeof fieldConfig.resource === 'string') {
        const resourceName = fieldConfig.resource;
        let resolvedResource: any = null;
        Object.defineProperty(fieldConfig, 'resource', {
          get() {
            if (!resolvedResource) {
              try {
                resolvedResource = resourceRegistry[resourceName] || require(`../resources/${resourceName}`);
              } catch (error) {
                console.error(`[defineResource] Could not resolve resource "${resourceName}":`, error);
              }
              if (resolvedResource && resolvedResource.default) {
                resolvedResource = resolvedResource.default;
              }
            }
            return resolvedResource;
          },
          configurable: true,
          enumerable: true,
        });
      }
      return fieldConfig;
    }),
    permissions: config.permissions,
    actions: config.actions?.map((action: any) =>
      typeof action?.config === 'function' ? action.config() : action
    ),
    endpoint: config.endpoint || (service as any)?.endpoint,
    titleField: config.titleField,
    selectableWhen: config.selectableWhen,
  };

  resourceRegistry[config.name] = resource;

  return resource;
}

export default defineResource;
