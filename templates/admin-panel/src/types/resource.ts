export interface FieldMessages {
  required?: string;
  email?: string;
  phone?: string;
  unique?: string;
  minLength?: string;
  maxLength?: string;
  min?: string;
  max?: string;
  [key: string]: string | undefined;
}

/**
 * Field configuration interface
 */
export interface FieldConfig {
  type: string;
  name: string;
  label?: string;
  resource?: Resource | any;
  table?: boolean;
  form?: boolean;
  detail?: boolean;
  filterable?: boolean;
  required?: boolean;
  columns?: any[];
  map?: string;
  minSize?: number;
  maxSize?: number;
  readonly?: boolean;
  compute?: (values: any) => any;
  default?: any;
  messages?: FieldMessages;
  trueLabel?: string;
  falseLabel?: string;
  /** Static options for select fields: keys are values, values are labels */
  options?: Record<string, string>;
  /**
   * Conditional visibility: a dot path into the current form values
   * (e.g. 'data.email'). The field is hidden by default and only shown
   * when the referenced value is truthy.
   */
  visibleWhen?: string;
  min?: number;
  max?: number;
  scale?: number;
  precision?: number;
  integer?: boolean;
  computed?: boolean;
  /**
   * Marks a child-table column as read-only/calculated.
   *
   * Only needed for ad-hoc columns that have no backing child field. Columns
   * whose child resource field is already `computed: true` (or defines
   * `computeExpression` / `compute`) are detected automatically.
   */
  isCalculated?: boolean;
  computeExpression?: string;
  sqlExpression?: string;
  transforms?: Array<{ type: string; [key: string]: any }>;
  displayRules?: Array<{ condition: string; badge?: { text: string; variant?: string }; [key: string]: any }>;
  lookup?: {
    resource: string;
    matchField?: string;
    matchValue: string;
    targetField: string;
    on?: 'change' | 'init';
    overwrite?: boolean;
    [key: string]: any;
  };
  /**
   * Marks a `select` field whose `resource` is the resource that owns it.
   * The parent dropdown then excludes the record being edited (and its
   * descendants) so a hierarchy cannot point at itself.
   */
  selfReference?: boolean;
  /**
   * JavaScript predicate evaluated against each referenced record to decide
   * whether it may be selected (e.g. `"data.isVariant === true"`).
   *
   * Overrides the referenced resource's `selectableWhen`. Applies to
   * resource-backed `select` and `tags` fields everywhere options are rendered.
   */
  optionFilter?: string;
  /**
   * Query filters sent to the referenced resource's endpoint before options
   * are built (e.g. `{ isMain: true }`). Keys must be real columns; the
   * `optionFilter` predicate is applied on top of the returned records.
   */
  optionFilters?: Record<string, any>;
  [key: string]: any;
}

/**
 * Field interface with chainable methods
 */
export interface Field {
  config(): FieldConfig;
  label(label: string): Field;
  resource(resource: Resource | any): Field;
  table(): Field;
  form(): Field;
  detail(): Field;
  filterable(): Field;
  required(): Field;
  columns(columns: any[]): Field;
  map(map: string): Field;
  minSize(min: number): Field;
  maxSize(max: number): Field;
  phone(): Field;
  readonly(isReadonly?: boolean): Field;
  compute(fn: (values: any) => any): Field;
  default(value: any): Field;
  messages(messages: FieldMessages): Field;
  trueLabel(label: string): Field;
  falseLabel(label: string): Field;
  options(options: Record<string, string>): Field;
  visibleWhen(condition: string): Field;
  min(min: number): Field;
  max(max: number): Field;
  scale(scale: number): Field;
  precision(precision: number): Field;
  integer(isInteger?: boolean): Field;
  computed(isComputed?: boolean): Field;
  computeExpression(expression: string): Field;
  sqlExpression(expression: string): Field;
  transforms(transforms: any[]): Field;
  displayRules(rules: any[]): Field;
  lookup(config: any): Field;
  selfReference(isSelfReference?: boolean): Field;
  optionFilter(expression: string): Field;
  optionFilters(filters: Record<string, any>): Field;
}

/**
 * Validation errors returned by resource validation hooks.
 * Maps a field name to one or more error messages.
 */
export type ResourceValidationErrors = Record<string, string | string[]>;

/**
 * Validation hook interface (frontend mirror of the backend's ValidatesResource).
 *
 * Implement this interface in a hook file placed under
 * src/resources/hooks/<resourceName>/ and register it in
 * src/resources/hooks/index.ts to have it run automatically
 * during store and update operations, after standard field validation.
 */
export interface ResourceValidationHook {
  validate: (
    /** Raw form values about to be submitted */
    data: any,
    /** Either 'store' or 'update' */
    action: 'store' | 'update',
    /** The existing record being updated (undefined on store) */
    record?: any
  ) => ResourceValidationErrors | void | Promise<ResourceValidationErrors | void>;
}

/**
 * Configuration for a reusable form/popup row action.
 *
 * The action opens a modal built from `fields`, optionally pre-filled with
 * `values`, and submits to `endpoint` (with `{id}` replaced by the record id).
 */
export interface ResourceActionForm {
  /** Dialog title */
  title?: string;
  /** Submission endpoint; supports `{id}`. Defaults to a POST against `<resource endpoint>/<record.id>`. */
  endpoint?: string;
  /** HTTP method for submission (default 'POST') */
  method?: 'POST' | 'PUT' | 'PATCH';
  /** Submit button label (default 'Submit') */
  submitLabel?: string;
  /** Message shown on success */
  successMessage?: string;
  /** Static default values keyed by field name */
  values?: Record<string, any>;
  /** Form fields using the shared field definition shape (name/type/label/...) */
  fields?: Field[] | FieldConfig[];
}

/**
 * Custom row action configuration (e.g. activate/deactivate).
 * Expressions are evaluated per row with the record available as `data`.
 */
export interface ResourceAction {
  /** Required permission to see/execute this action (superusers always pass) */
  permission?: string;
  /** Evaluates to the request path appended to `<endpoint>/<record.id>` (e.g. '/deactivate') */
  actionExpression?: string;
  /**
   * Evaluates to the button label; falsy hides the button for that row.
   * Takes precedence over `label` when both are set.
   */
  labelExpression?: string;
  /**
   * Static button label, rendered as-is. Only used when `labelExpression` is
   * absent. To build the label from the row, use `labelExpression` instead.
   */
  label?: string;
  /** Show a confirmation dialog before executing */
  confirm?: boolean;
  /**
   * Custom JavaScript executed with an injected helper API
   * ({ data, record, api, message, modal, refresh, openForm, close, values }).
   * Handlers may be async and use `await`.
   */
  handler?: string;
  /** Opens a reusable form/popup dialog and submits to a custom endpoint */
  form?: ResourceActionForm;
  [key: string]: any;
}

/**
 * Resource interface
 */
export interface Resource<T = any> {
  name: string;
  service: CrudService<T>;
  fields: FieldConfig[];
  permissions: {
    create: string;
    edit: string;
    view: string;
    delete: string;
  };
  /** Custom row actions rendered in the grid */
  actions?: ResourceAction[];
  /** Base endpoint used to execute custom actions */
  endpoint?: string;
  /** Field used as the record's human-readable title (e.g. `name`) */
  titleField?: string;
  /**
   * Default JavaScript predicate deciding whether a record of this resource may
   * be picked in any field that references it (e.g. `"data.isMain === true"`).
   * A field's `optionFilter` overrides it.
   */
  selectableWhen?: string;
}

/**
 * CrudService interface
 */
export interface CrudService<T = any> {
  /** Base endpoint this service was created from (used for custom actions) */
  endpoint?: string;
  list(config?: any): Promise<T[]>;
  query(config?: any): Promise<T[]>;
  get(id: string | number, config?: any): Promise<T>;
  create(data: Partial<T>, config?: any): Promise<T>;
  update(id: string | number, data: Partial<T>, config?: any): Promise<T>;
  delete(id: string | number, config?: any): Promise<void>;
}

export default Resource;
