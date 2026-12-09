'use client';

import React, { useState, useEffect } from 'react';
import { Form, Input as AntInput, Select, InputNumber, DatePicker, TimePicker, Checkbox, Upload, message, Button } from 'antd';
import { PlusOutlined, DeleteOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import type { FieldConfig } from '../../types/resource';
import { validateField, validateWithHooks } from '../../utils/validation';
import apiService from '../../api/apiService';
import {
  collectDescendantIds,
  filterSelectableRecords,
  isSelfReference,
  loadResourceRecord,
  loadResourceRecords,
  toResourceOptions,
} from '../../utils/resourceOptions';

interface FormFieldProps {
  field: FieldConfig;
  form: any;
  initialValues?: any;
  name?: string | number | (string | number)[];
  noLabel?: boolean;
  parentName?: string;
  /** Resource name used to resolve validation hooks (e.g. 'users') */
  resourceName?: string;
  /** Either 'store' or 'update' — passed to validation hooks */
  action?: 'store' | 'update';
  /** The existing record being updated (undefined on store) */
  record?: any;
}

const formatColumnLabel = (name: string): string => {
  if (!name) return '';
  return name
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\b\w/g, (char) => char.toUpperCase());
};

interface TableColumnParsed {
  name: string;
  label: string;
  value?: (data: any) => any;
  isCalculated: boolean;
  isHidden: boolean;
  colFieldConfig: FieldConfig;
}

const CalculatedCell: React.FC<{
  form: any;
  tableName: string;
  rowIndex: number;
  col: TableColumnParsed;
}> = ({ form, tableName, rowIndex, col }) => {
  const rowData = Form.useWatch([tableName, rowIndex], form);

  const hasExpression =
    typeof col.value === 'function' ||
    Boolean(col.colFieldConfig?.computeExpression) ||
    typeof col.colFieldConfig?.compute === 'function';

  let calculatedValue: any = '';
  if (col.value && typeof col.value === 'function') {
    try {
      calculatedValue = col.value(rowData || {});
      if (Number.isNaN(calculatedValue) || calculatedValue === undefined || calculatedValue === null) {
        calculatedValue = '';
      }
    } catch (e) {
      calculatedValue = '';
    }
  } else if (col.colFieldConfig?.computeExpression) {
    try {
      const data = rowData || {};
      // eslint-disable-next-line no-eval
      calculatedValue = eval(col.colFieldConfig.computeExpression);
      if (Number.isNaN(calculatedValue) || calculatedValue === undefined || calculatedValue === null) {
        calculatedValue = '';
      }
    } catch (e) {
      calculatedValue = '';
    }
  } else if (col.colFieldConfig?.compute && typeof col.colFieldConfig.compute === 'function') {
    try {
      calculatedValue = col.colFieldConfig.compute(rowData || {});
      if (Number.isNaN(calculatedValue) || calculatedValue === undefined || calculatedValue === null) {
        calculatedValue = '';
      }
    } catch (e) {
      calculatedValue = '';
    }
  }

  // A calculated column may be flagged without owning an expression (e.g. the
  // child field is computed on the server). Fall back to the value present on
  // the row instead of showing an empty cell.
  if (!hasExpression && rowData && rowData[col.name] !== undefined && rowData[col.name] !== null) {
    calculatedValue = rowData[col.name];
  }

  useEffect(() => {
    if (calculatedValue !== '') {
      const currentValue = form.getFieldValue([tableName, rowIndex, col.name]);
      if (currentValue !== calculatedValue) {
        form.setFieldValue([tableName, rowIndex, col.name], calculatedValue);
      }
    }
  }, [calculatedValue, form, tableName, rowIndex, col.name]);

  return (
    <div
      style={{
        padding: '5px 12px',
        backgroundColor: '#fafafa',
        borderRadius: '6px',
        border: '1px solid #d9d9d9',
        minHeight: '32px',
        display: 'flex',
        alignItems: 'center',
        fontWeight: 500,
        color: '#262626',
      }}
    >
      <Form.Item name={[rowIndex, col.name]} hidden style={{ display: 'none' }}>
        <AntInput type="hidden" />
      </Form.Item>
      {calculatedValue !== '' ? calculatedValue : '-'}
    </div>
  );
};

const TableWidget: React.FC<{
  field: FieldConfig;
  form: any;
  resourceName?: string;
  action?: 'store' | 'update';
  record?: any;
}> = ({ field, form, resourceName, action, record }) => {
  const rawColumns: any[] = field.columns || [];

  // Extract fields from selected resource if available
  const resourceFields: FieldConfig[] =
    field.resource && typeof field.resource === 'object' && Array.isArray(field.resource.fields)
      ? field.resource.fields.map((f: any) => (typeof f.config === 'function' ? f.config() : f))
      : [];

  // Parse columns
  const parsedColumns: TableColumnParsed[] = rawColumns.map((col: any) => {
    const colName = typeof col === 'string' ? col : col.name;
    const colValueFn = typeof col === 'object' ? col.value : undefined;
    const colExplicitLabel = typeof col === 'object' ? col.label : undefined;

    // Look up in resource fields
    const resField = resourceFields.find((f: FieldConfig) => f.name === colName);

    const label = colExplicitLabel || resField?.label || formatColumnLabel(colName);
    const isHidden = colName.toLowerCase() === 'id' || resField?.type === 'hidden';

    // Calculated columns are inferred from the child resource definition so
    // callers do not need to repeat `isCalculated: true` on the parent table
    // field. An explicit flag (on the column or the child field) is still
    // honoured for ad-hoc expressions that have no resource behind them.
    const colOptions = typeof col === 'object' ? col : {};
    const isCalculated =
      typeof colValueFn === 'function' ||
      (colOptions.isCalculated !== undefined
        ? Boolean(colOptions.isCalculated)
        : Boolean(
            resField?.isCalculated ||
              resField?.computed ||
              resField?.computeExpression ||
              resField?.compute ||
              colOptions.computed ||
              colOptions.computeExpression ||
              colOptions.compute
          ));

    const colFieldConfig: FieldConfig = {
      type: resField?.type || 'text',
      name: colName,
      label: label,
      ...(resField || {}),
      ...(typeof col === 'object' ? col : {}),
    };

    return {
      name: colName,
      label,
      value: colValueFn,
      isCalculated,
      isHidden,
      colFieldConfig,
    };
  });

  const visibleColumns = parsedColumns.filter((c) => !c.isHidden);
  const hiddenColumns = parsedColumns.filter((c) => c.isHidden);

  // Build default values object for new table rows from column field configs
  const rowDefaults = (resourceFields || []).reduce((acc: Record<string, any>, f: FieldConfig) => {
    if (f.default !== undefined) {
      acc[f.name] = f.default;
    }
    return acc;
  }, {});
  const hasRowDefaults = Object.keys(rowDefaults).length > 0;

  return (
    <div style={{ marginBottom: 24 }}>
      {field.label && (
        <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 8, color: '#1f1f1f' }}>
          {field.label}
        </div>
      )}
      <Form.List name={field.name}>
        {(fields, { add, remove }) => (
          <div
            style={{
              border: '1px solid #f0f0f0',
              borderRadius: '8px',
              overflow: 'hidden',
              backgroundColor: '#fff',
            }}
          >
            <table
              style={{
                width: '100%',
                borderCollapse: 'collapse',
                textAlign: 'left',
                fontSize: 14,
              }}
            >
              <thead>
                <tr style={{ backgroundColor: '#fafafa', borderBottom: '1px solid #f0f0f0' }}>
                  <th style={{ padding: '10px 12px', width: 48, textAlign: 'center', color: '#595959', fontWeight: 600 }}>#</th>
                  {visibleColumns.map((col) => (
                    <th key={col.name} style={{ padding: '10px 12px', color: '#595959', fontWeight: 600 }}>
                      {col.label}
                    </th>
                  ))}
                  <th style={{ padding: '10px 12px', width: 60, textAlign: 'center', color: '#595959', fontWeight: 600 }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {fields.length === 0 ? (
                  <tr>
                    <td
                      colSpan={visibleColumns.length + 2}
                      style={{
                        textAlign: 'center',
                        padding: '24px 12px',
                        color: '#8c8c8c',
                      }}
                    >
                      No items added yet.
                    </td>
                  </tr>
                ) : (
                  fields.map((rowField, index) => (
                    <tr key={rowField.key} style={{ borderBottom: '1px solid #f0f0f0' }}>
                      <td style={{ padding: '8px 12px', textAlign: 'center', color: '#8c8c8c', verticalAlign: 'top' }}>
                        {index + 1}
                      </td>

                      {/* Hidden fields like ID */}
                      {hiddenColumns.map((hCol) => (
                        <td key={hCol.name} style={{ display: 'none' }}>
                          <Form.Item name={[rowField.name, hCol.name]} hidden style={{ display: 'none' }}>
                            <AntInput type="hidden" />
                          </Form.Item>
                        </td>
                      ))}

                      {/* Visible Column Cells */}
                      {visibleColumns.map((col) => (
                        <td key={col.name} style={{ padding: '8px 12px', verticalAlign: 'top' }}>
                          {col.isCalculated ? (
                            <CalculatedCell
                              form={form}
                              tableName={field.name}
                              rowIndex={rowField.name}
                              col={col}
                            />
                          ) : (
                            <FormField
                              field={col.colFieldConfig}
                              form={form}
                              name={[rowField.name, col.name]}
                              parentName={field.name}
                              resourceName={resourceName}
                              action={action}
                              record={record}
                              noLabel
                            />
                          )}
                        </td>
                      ))}

                      {/* Action Cell */}
                      <td style={{ padding: '8px 12px', textAlign: 'center', verticalAlign: 'top' }}>
                        <Button
                          type="text"
                          danger
                          icon={<DeleteOutlined />}
                          onClick={() => remove(rowField.name)}
                        />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
            <div style={{ padding: '8px 12px', borderTop: '1px solid #f0f0f0', backgroundColor: '#fafafa' }}>
              <Button
                type="dashed"
                onClick={() => add(hasRowDefaults ? rowDefaults : undefined)}
                icon={<PlusOutlined />}
                block
              >
                Add Item
              </Button>
            </div>
          </div>
        )}
      </Form.List>
    </div>
  );
};

const applyTransforms = (val: any, transforms: any[] | undefined): any => {
  if (val === undefined || val === null || !Array.isArray(transforms) || typeof val !== 'string') {
    return val;
  }

  let result = val;
  transforms.forEach((transform: any) => {
    if (!transform) return;
    const type = typeof transform === 'string' ? transform : transform.type;
    if (typeof result === 'string') {
      switch (type) {
        case 'uppercase':
        case 'upper':
          result = result.toUpperCase();
          break;
        case 'lowercase':
        case 'lower':
          result = result.toLowerCase();
          break;
        case 'trim':
          result = result.trim();
          break;
        case 'slugify':
          result = result.toLowerCase().trim().replace(/[\s\W-]+/g, '-');
          break;
        case 'custom':
          if (transform.expression) {
            try {
              const value = result;
              // eslint-disable-next-line no-eval
              result = eval(transform.expression);
            } catch (e) {
              console.error('Error applying custom transform:', e);
            }
          }
          break;
        default:
          break;
      }
    }
  });
  return result;
};

const ComputedWatcher: React.FC<{
  field: FieldConfig;
  form: any;
  fieldName: any;
}> = ({ field, form, fieldName }) => {
  const allValues = Form.useWatch([], form);

  useEffect(() => {
    if (!form) return;

    if (field.computeExpression) {
      try {
        const data = allValues || {};
        // eslint-disable-next-line no-eval
        const computedVal = eval(field.computeExpression);
        if (computedVal !== undefined) {
          const currentVal = form.getFieldValue(fieldName);
          if (currentVal !== computedVal) {
            form.setFieldValue(fieldName, computedVal);
          }
        }
      } catch (e) {
        // May fail if referenced values are not yet defined during typing
      }
    } else if (field.compute && typeof field.compute === 'function') {
      try {
        const computedVal = field.compute(allValues || {});
        if (computedVal !== undefined) {
          const currentVal = form.getFieldValue(fieldName);
          if (currentVal !== computedVal) {
            form.setFieldValue(fieldName, computedVal);
          }
        }
      } catch (e) {
        console.error(`Error computing value for field ${field.name}:`, e);
      }
    }
  }, [allValues, field, form, fieldName]);

  return null;
};

const LookupWatcher: React.FC<{
  field: FieldConfig;
  form: any;
  fieldName: any;
  parentName?: string;
  rowIndex?: number;
}> = ({ field, form, fieldName, parentName, rowIndex }) => {
  const lookup = field.lookup;
  const matchPath = lookup?.matchValue ? lookup.matchValue.replace(/^data\./, '') : null;
  const watchTarget = parentName && rowIndex !== undefined && matchPath
    ? [parentName, rowIndex, matchPath]
    : (matchPath ? matchPath.split('.') : []);

  const watchedValue = Form.useWatch(watchTarget, form);
  const [lastMatched, setLastMatched] = useState<any>(undefined);

  useEffect(() => {
    if (!form || !lookup || watchedValue === undefined || watchedValue === null || watchedValue === '') {
      return;
    }

    if (watchedValue === lastMatched) {
      return;
    }

    let isMounted = true;
    const executeLookup = async () => {
      try {
        const resourceEndpoint = lookup.resource.startsWith('/') ? lookup.resource : `/api/${lookup.resource}`;
        const matchField = lookup.matchField || 'id';
        let matchedRecord: any = null;

        if (matchField === 'id') {
          matchedRecord = await apiService.get(`${resourceEndpoint}/${watchedValue}`);
        } else {
          const list = await apiService.get(`${resourceEndpoint}?filters[${matchField}]=${encodeURIComponent(watchedValue)}`);
          if (Array.isArray(list) && list.length > 0) {
            matchedRecord = list[0];
          }
        }

        if (isMounted && matchedRecord) {
          const targetVal = matchedRecord[lookup.targetField];
          if (targetVal !== undefined) {
            const currentVal = form.getFieldValue(fieldName);
            if (lookup.overwrite !== false || currentVal === undefined || currentVal === null || currentVal === '') {
              form.setFieldValue(fieldName, targetVal);
            }
          }
          setLastMatched(watchedValue);
        }
      } catch (err) {
        console.error(`Lookup failed for ${field.name}:`, err);
      }
    };

    executeLookup();

    return () => {
      isMounted = false;
    };
  }, [watchedValue, field, form, fieldName, lookup, lastMatched]);

  return null;
};


const FormField: React.FC<FormFieldProps> = ({ field, form, initialValues, name, noLabel, parentName, resourceName, action, record }) => {
  const [options, setOptions] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  // Static options take precedence over remote resource options
  const staticOptions: { label: string; value: string }[] | null = field.options
    ? Object.entries(field.options).map(([value, label]) => ({ value, label: String(label) }))
    : null;

  const fieldName = name !== undefined ? name : field.name;
  const fullPath = parentName
    ? [parentName, ...(Array.isArray(fieldName) ? fieldName : [fieldName])]
    : fieldName;

  useEffect(() => {
    if ((field.type === 'select' || field.type === 'tags') && field.resource && !staticOptions) {
      fetchOptions();
    }
  }, [field, record?.id]);

  // Apply default value for new records (only if no value is currently set)
  useEffect(() => {
    if (field.default !== undefined && form) {
      const currentValue = form.getFieldValue(fullPath);
      if (currentValue === undefined || currentValue === null) {
        let defaultValue = field.default;
        if (field.type === 'date' && defaultValue === 'today') {
          defaultValue = dayjs();
        }
        form.setFieldValue(fullPath, defaultValue);
      }
    }
  }, [field.default, field.type, form, fullPath]);

  const fetchOptions = async () => {
    try {
      setLoading(true);
      const res = field.resource;
      const currentValue = form.getFieldValue(fullPath);
      const records = await loadResourceRecords(res, field.optionFilters);

      // `optionFilter` / the resource's `selectableWhen` restrict which
      // referenced records may be picked (e.g. variants only, main-level
      // accounts only).
      let available = filterSelectableRecords(records, field);

      // A self-referencing (hierarchical) field must not offer the record being
      // edited or any of its descendants, otherwise saving creates a cycle.
      // Auto-detection is limited to top-level fields; child-table rows pass a
      // `parentName` and may legitimately reference the parent resource.
      const excluded = new Set<string>();
      const selfLink = isSelfReference(field, parentName ? undefined : resourceName);
      if (selfLink && record?.id !== undefined && record?.id !== null) {
        const descendants = collectDescendantIds(records, field.name, record.id);
        descendants.add(String(record.id));
        descendants.forEach((id) => excluded.add(id));
        available = available.filter((item: any) => {
          const id = item?.id;
          return id === undefined || id === null || !excluded.has(String(id));
        });
      }

      // Keep an existing value selectable even when it is filtered out (e.g. a
      // legacy parent, or a record hidden by `optionFilters` server-side), so
      // editing a record does not silently replace or lose its label.
      if (currentValue !== undefined && currentValue !== null && currentValue !== '') {
        const currentKey = String(currentValue);
        const alreadyListed = available.some((item: any) => String(item?.id) === currentKey);
        if (!alreadyListed && !excluded.has(currentKey)) {
          const current =
            records.find((item: any) => String(item?.id) === currentKey) ??
            (await loadResourceRecord(res, currentValue));
          if (current) {
            available = [...available, current];
          }
        }
      }

      const mappedOptions = toResourceOptions(available, res);
      setOptions(mappedOptions);

      // Auto-map current text/label value (e.g., "ROLE_ADMIN") to its option ID value (e.g., 1)
      if (currentValue !== undefined && currentValue !== null) {
        const matchingOption = mappedOptions.find(
          (opt) => opt.label === currentValue || String(opt.value) === String(currentValue)
        );
        if (matchingOption && matchingOption.value !== currentValue) {
          form.setFieldValue(fullPath, matchingOption.value);
        }
      }
    } catch (error) {
      message.error(`Failed to fetch options for ${field.label || field.name}`);
      console.error('Error fetching options:', error);
    } finally {
      setLoading(false);
    }
  };

  if (field.type === 'table') {
    return <TableWidget field={field} form={form} resourceName={resourceName} action={action} record={record} />;
  }

  const isReadOnly = Boolean(field.readonly || field.computed || field.computeExpression || field.compute);

  const handleBlur = (e?: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (!form || !Array.isArray(field.transforms) || field.transforms.length === 0) return;
    const currentVal = form.getFieldValue(fullPath);
    if (typeof currentVal === 'string') {
      const transformed = applyTransforms(currentVal, field.transforms);
      if (transformed !== currentVal) {
        form.setFieldValue(fullPath, transformed);
      }
    }
  };

  const renderInput = () => {
    switch (field.type) {
      case 'text':
        return <AntInput readOnly={isReadOnly} onBlur={handleBlur} placeholder={`Enter ${field.label || field.name}`} />;
      
      case 'email':
        return <AntInput readOnly={isReadOnly} onBlur={handleBlur} type="email" placeholder={`Enter ${field.label || field.name}`} />;
      
      case 'password':
        return <AntInput.Password readOnly={isReadOnly} onBlur={handleBlur} placeholder={`Enter ${field.label || field.name}`} />;
      
      case 'number':
        return (
          <InputNumber
            readOnly={isReadOnly}
            min={field.min}
            max={field.max}
            step={field.integer ? 1 : undefined}
            precision={field.integer ? 0 : undefined}
            placeholder={`Enter ${field.label || field.name}`}
            style={{ width: '100%' }}
          />
        );
      
      case 'decimal':
        return (
          <InputNumber
            readOnly={isReadOnly}
            min={field.min}
            max={field.max}
            step={field.scale !== undefined ? Math.pow(10, -field.scale) : 0.01}
            precision={field.scale !== undefined ? field.scale : 2}
            placeholder={`Enter ${field.label || field.name}`}
            style={{ width: '100%' }}
          />
        );
      
      case 'textarea':
        return <AntInput.TextArea readOnly={isReadOnly} onBlur={handleBlur} rows={4} placeholder={`Enter ${field.label || field.name}`} />;
      
      case 'select':
        return (
          <Select
            disabled={isReadOnly}
            placeholder={`Select ${field.label || field.name}`}
            loading={loading}
            options={staticOptions ?? options}
            allowClear
            optionFilterProp="label"
          />
        );

      case 'tags':
        return (
          <Select
            disabled={isReadOnly}
            mode="multiple"
            placeholder={`Select ${field.label || field.name}`}
            loading={loading}
            options={options}
            allowClear
            optionFilterProp="label"
          />
        );

      case 'date':
        return <DatePicker disabled={isReadOnly} style={{ width: '100%' }} />;

      case 'time':
        return <TimePicker disabled={isReadOnly} style={{ width: '100%' }} />;
      
      case 'boolean':
        return (
          <Checkbox disabled={isReadOnly}>
            {noLabel ? undefined : (field.label || field.name)}
          </Checkbox>
        );

      case 'file':
        return (
          <Upload
            accept={field.accept}
            disabled={isReadOnly}
            beforeUpload={(file) => {
              // Validate file size
              if (field.maxSize && file.size > field.maxSize * 1024 * 1024) {
                message.error(`File size must be less than ${field.maxSize}MB`);
                return false;
              }
              return false; // Prevent automatic upload
            }}
            maxCount={1}
            customRequest={({ onSuccess, file }) => {
              // Custom request to prevent actual upload and just store the file
              onSuccess?.(file);
            }}
          >
            <AntInput placeholder={`Select ${field.label || field.name}`} readOnly />
          </Upload>
        );

      default:
        return <AntInput readOnly={isReadOnly} onBlur={handleBlur} placeholder={`Enter ${field.label || field.name}`} />;
    }
  };

  const buildRules = () => {
    const rules: any[] = [];

    if (field.validations || field.options || resourceName) {
      rules.push({
        validator: async (_rule: any, value: any) => {
          const allValues = form ? form.getFieldsValue() : {};
          const result = validateField(field, value, allValues);
          if (!result.valid && result.error) {
            throw new Error(result.error);
          }

          // Run resource validation hooks (mirrors backend ValidatesResource)
          if (resourceName) {
            const hookErrors = await validateWithHooks(
              resourceName,
              allValues,
              action || 'store',
              record
            );
            const fieldKey = Array.isArray(fieldName)
              ? fieldName[fieldName.length - 1]
              : fieldName;
            const hookError = hookErrors[field.name] || hookErrors[String(fieldKey)];
            if (hookError) {
              throw new Error(hookError);
            }
          }
        },
      });
    }

    return rules;
  };

  return (
    <>
      {(field.compute || field.computeExpression || field.computed) && (
        <ComputedWatcher field={field} form={form} fieldName={fullPath} />
      )}
      {field.lookup && (
        <LookupWatcher
          field={field}
          form={form}
          fieldName={fullPath}
          parentName={parentName}
          rowIndex={Array.isArray(fieldName) ? Number(fieldName[0]) : undefined}
        />
      )}
      <Form.Item
        label={noLabel || field.type === 'boolean' ? undefined : (field.label || field.name)}
        name={fieldName}
        rules={buildRules()}
        valuePropName={field.type === 'boolean' ? 'checked' : field.type === 'file' ? 'fileList' : 'value'}
        getValueProps={(val) => {
          if (field.type === 'boolean') {
            return { checked: val };
          }
          if (field.type === 'date' && val) {
            const dateVal = val === 'today' ? dayjs() : (dayjs.isDayjs(val) ? val : dayjs(val));
            return { value: dateVal.isValid() ? dateVal : null };
          }
          if (field.type === 'time' && val) {
            return { value: dayjs.isDayjs(val) ? val : dayjs(val, 'HH:mm:ss') };
          }
          return { value: val };
        }}
        {...(field.type === 'file' ? { getValueFromEvent: (e: any) => (Array.isArray(e) ? e : e?.fileList) } : {})}
        style={noLabel ? { marginBottom: 0 } : undefined}
      >
        {renderInput()}
      </Form.Item>
    </>
  );
};

export default FormField;
