import { Field, FieldConfig, FieldMessages, ResourceAction } from '../types/resource';

/**
 * Field builder class
 */
class FieldBuilder implements Field {
  private _config: FieldConfig;

  constructor(type: string, name: string) {
    this._config = {
      type,
      name,
    };
  }

  config(): FieldConfig {
    return { ...this._config };
  }

  label(label: string): Field {
    this._config.label = label;
    return this;
  }

  resource(resource: any): Field {
    this._config.resource = resource;
    return this;
  }

  table(): Field {
    this._config.table = true;
    return this;
  }

  form(): Field {
    this._config.form = true;
    return this;
  }

  detail(): Field {
    this._config.detail = true;
    return this;
  }

  filterable(): Field {
    this._config.filterable = true;
    return this;
  }

  required(): Field {
    this._config.validations = {
      ...this._config.validations,
      required: {},
    };
    return this;
  }

  minSize(min: number): Field {
    this._config.validations = {
      ...this._config.validations,
      minSize: { min },
    };
    return this;
  }

  maxSize(max: number): Field {
    this._config.validations = {
      ...this._config.validations,
      maxSize: { max },
    };
    return this;
  }

  email(): Field {
    this._config.validations = {
      ...this._config.validations,
      email: {},
    };
    return this;
  }

  phone(): Field {
    this._config.type = 'phone';
    this._config.validations = {
      ...this._config.validations,
      phone: {},
    };
    return this;
  }

  searchable(): Field {
    this._config.searchable = true;
    return this;
  }

  sortable(): Field {
    this._config.sortable = true;
    return this;
  }

  unique(): Field {
    this._config.unique = true;
    return this;
  }

  accept(accept: string): Field {
    this._config.accept = accept;
    return this;
  }

  columns(columns: any[]): Field {
    this._config.columns = columns;
    return this;
  }

  map(map: string): Field {
    this._config.map = map;
    return this;
  }

  readonly(isReadonly: boolean = true): Field {
    this._config.readonly = isReadonly;
    return this;
  }

  compute(fn: (values: any) => any): Field {
    this._config.compute = fn;
    return this;
  }

  default(value: any): Field {
    this._config.default = value;
    return this;
  }

  messages(messages: FieldMessages): Field {
    this._config.messages = {
      ...this._config.messages,
      ...messages,
    };
    return this;
  }

  trueLabel(label: string): Field {
    this._config.trueLabel = label;
    return this;
  }

  falseLabel(label: string): Field {
    this._config.falseLabel = label;
    return this;
  }

  options(options: Record<string, string>): Field {
    this._config.options = options;
    return this;
  }

  visibleWhen(condition: string): Field {
    this._config.visibleWhen = condition;
    return this;
  }

  min(min: number): Field {
    this._config.min = min;
    this._config.validations = {
      ...this._config.validations,
      min,
    };
    return this;
  }

  max(max: number): Field {
    this._config.max = max;
    this._config.validations = {
      ...this._config.validations,
      max,
    };
    return this;
  }

  scale(scale: number): Field {
    this._config.scale = scale;
    return this;
  }

  precision(precision: number): Field {
    this._config.precision = precision;
    return this;
  }

  integer(isInteger: boolean = true): Field {
    this._config.integer = isInteger;
    return this;
  }

  computed(isComputed: boolean = true): Field {
    this._config.computed = isComputed;
    return this;
  }

  computeExpression(expression: string): Field {
    this._config.computeExpression = expression;
    return this;
  }

  sqlExpression(expression: string): Field {
    this._config.sqlExpression = expression;
    return this;
  }

  transforms(transforms: any[]): Field {
    this._config.transforms = transforms;
    return this;
  }

  displayRules(rules: any[]): Field {
    this._config.displayRules = rules;
    return this;
  }

  lookup(config: any): Field {
    this._config.lookup = config;
    return this;
  }

  selfReference(isSelfReference: boolean = true): Field {
    this._config.selfReference = isSelfReference;
    return this;
  }

  optionFilter(expression: string): Field {
    this._config.optionFilter = expression;
    return this;
  }

  optionFilters(filters: Record<string, any>): Field {
    this._config.optionFilters = filters;
    return this;
  }
}

/**
 * Action builder class for custom row actions (e.g. activate/deactivate)
 */
class ActionBuilder implements ResourceAction {
  private _config: ResourceAction;

  constructor() {
    this._config = {};
  }

  config(): ResourceAction {
    return { ...this._config };
  }

  permission(permission: string): ActionBuilder {
    this._config.permission = permission;
    return this;
  }

  actionExpression(expression: string): ActionBuilder {
    this._config.actionExpression = expression;
    return this;
  }

  labelExpression(expression: string): ActionBuilder {
    this._config.labelExpression = expression;
    return this;
  }

  /** Static button label; `labelExpression` wins when both are set. */
  label(label: string): ActionBuilder {
    this._config.label = label;
    return this;
  }

  confirm(confirm: boolean = true): ActionBuilder {
    this._config.confirm = confirm;
    return this;
  }

  handler(handler: string): ActionBuilder {
    this._config.handler = handler;
    return this;
  }

  form(form: any): ActionBuilder {
    this._config.form = form;
    return this;
  }

  // Allow arbitrary extra options
  [key: string]: any;
}

/**
 * Field utility function
 * Creates field builders for different types
 */
export const field = {
  text(name: string): Field {
    return new FieldBuilder('text', name);
  },

  email(name: string): Field {
    return new FieldBuilder('email', name);
  },

  phone(name: string): Field {
    const builder = new FieldBuilder('phone', name);
    builder.phone();
    return builder;
  },

  select(name: string): Field {
    return new FieldBuilder('select', name);
  },

  staticSelect(name: string, options: Record<string, string>): Field {
    return new FieldBuilder('select', name).options(options);
  },

  tags(name: string): Field {
    return new FieldBuilder('tags', name);
  },

  number(name: string): Field {
    return new FieldBuilder('number', name);
  },

  decimal(name: string): Field {
    return new FieldBuilder('decimal', name);
  },

  date(name: string): Field {
    return new FieldBuilder('date', name);
  },

  time(name: string): Field {
    return new FieldBuilder('time', name);
  },

  boolean(name: string): Field {
    return new FieldBuilder('boolean', name);
  },

  textarea(name: string): Field {
    return new FieldBuilder('textarea', name);
  },

  password(name: string): Field {
    return new FieldBuilder('password', name);
  },

  file(name: string): Field {
    return new FieldBuilder('file', name);
  },

  table(name: string): Field {
    return new FieldBuilder('table', name);
  },

  foreign(name: string): Field {
    return new FieldBuilder('foreign', name);
  },
};

/**
 * Creates an action builder for a custom row action
 * Usage: action().permission('users.deactivate').actionExpression("data.status == 'Active' ? '/deactivate' : '/activate'").labelExpression("data.status == 'Active' ? 'Deactivate' : 'Activate'").confirm()
 *
 * For a constant button label use `.label('Download PDF')` instead of
 * `.labelExpression(...)`. `labelExpression` wins when both are set.
 */
export const action = (): ActionBuilder => new ActionBuilder();

export default field;
