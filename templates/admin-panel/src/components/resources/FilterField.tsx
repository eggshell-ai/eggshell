'use client';

import React, { useState, useEffect } from 'react';
import { Form, Input as AntInput, Select, Checkbox, Row, Col } from 'antd';
import type { FieldConfig } from '../../types/resource';
import { filterSelectableRecords, loadResourceRecords, toResourceOptions } from '../../utils/resourceOptions';
import type { ResourceOption } from '../../utils/resourceOptions';

/** Name of the hidden form field tracking the "Is Empty" checkbox per field */
export const isEmptyFlagName = (fieldName: string) => `${fieldName}__isEmpty`;

interface FilterFieldProps {
  field: FieldConfig;
}

/**
 * Renders a single filter control for a filterable field.
 *
 * - Text-like fields render a search input plus an explicit "Is Empty" checkbox.
 *   When "Is Empty" is checked, the text value is ignored.
 * - Boolean fields render a dropdown with "Any", "Yes", "No" options.
 *   "Any" (default) means no filtering on this field.
 * - Other field types fall back to a sensible default control.
 */
const FilterField: React.FC<FilterFieldProps> = ({ field }) => {
  const [isEmpty, setIsEmpty] = useState(false);
  const [resourceOptions, setResourceOptions] = useState<ResourceOption[] | null>(null);
  const form = Form.useFormInstance();

  const label = field.label || field.name;

  const staticOptions: ResourceOption[] | null = field.options
    ? Object.entries(field.options).map(([value, optionLabel]) => ({ value, label: String(optionLabel) }))
    : null;

  // Resource-backed selects list the referenced records; the field's own
  // `resource` definition is not a list of values (that used to render field
  // names instead of records).
  useEffect(() => {
    if (field.type !== 'select' || field.options || !field.resource) {
      setResourceOptions(null);
      return;
    }

    let cancelled = false;
    loadResourceRecords(field.resource, field.optionFilters)
      .then((records) => {
        if (!cancelled) {
          setResourceOptions(
            toResourceOptions(filterSelectableRecords(records, field), field.resource)
          );
        }
      })
      .catch(() => {
        if (!cancelled) setResourceOptions([]);
      });

    return () => {
      cancelled = true;
    };
  }, [field]);

  const renderControl = () => {
    switch (field.type) {
      case 'text':
      case 'email':
      case 'textarea':
      case 'password':
      case 'phone':
        return (
          <Row gutter={8} align="middle">
            <Col flex="auto">
              <Form.Item
                name={field.name}
                noStyle
                getValueProps={(val) => ({ value: isEmpty ? undefined : val })}
              >
                <AntInput
                  placeholder={`Search ${label}...`}
                  disabled={isEmpty}
                  allowClear
                />
              </Form.Item>
            </Col>
            <Col flex="none">
              <Form.Item
                name={isEmptyFlagName(field.name)}
                noStyle
                valuePropName="checked"
                initialValue={false}
              >
                <Checkbox
                  onChange={(e) => {
                    setIsEmpty(e.target.checked);
                    if (e.target.checked) {
                      // Clear the text value when switching to "Is Empty" mode
                      form.setFieldValue(field.name, undefined);
                    }
                  }}
                >
                  Is Empty
                </Checkbox>
              </Form.Item>
            </Col>
          </Row>
        );

      case 'boolean':
        return (
          <Form.Item name={field.name} noStyle initialValue="any">
            <Select
              placeholder={`Filter ${label}`}
              allowClear
              options={[
                { label: 'Any', value: 'any' },
                { label: 'Yes', value: 'yes' },
                { label: 'No', value: 'no' },
              ]}
            />
          </Form.Item>
        );

      case 'select':
        return (
          <Form.Item name={field.name} noStyle>
            <Select
              placeholder={`Filter ${label}`}
              allowClear
              showSearch
              optionFilterProp="label"
              options={staticOptions ?? resourceOptions ?? []}
            />
          </Form.Item>
        );

      case 'foreign':
      case 'number':
        return (
          <Form.Item name={field.name} noStyle>
            <AntInput placeholder={`Filter ${label}...`} allowClear />
          </Form.Item>
        );

      default:
        return (
          <Form.Item name={field.name} noStyle>
            <AntInput placeholder={`Filter ${label}...`} allowClear />
          </Form.Item>
        );
    }
  };

  return (
    <Form.Item label={label} style={{ marginBottom: 16 }}>
      {renderControl()}
    </Form.Item>
  );
};

export default FilterField;
