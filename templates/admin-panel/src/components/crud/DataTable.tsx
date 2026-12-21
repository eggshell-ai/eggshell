'use client';

import React, { useState, useEffect } from 'react';
import { Table, Card, Button, Input, Space, DatePicker, Select, Tag } from 'antd';
import { SearchOutlined, ReloadOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import apiService from '../../api/apiService';
import { formatCurrency, formatNumber } from '../../services/currencyService';
import type { Resource } from '../../types/resource';
import { resolveResource } from '../../utils/defineResource';
import {
  filterSelectableRecords,
  loadResourceRecords,
  toResourceOptions,
} from '../../utils/resourceOptions';
import type { ResourceOption } from '../../utils/resourceOptions';

export interface DataTableFilter {
  name: string;
  type: 'select' | 'dateRange' | 'text';
  label?: string;
  placeholder?: string;
  options?: Record<string, string> | { label: string; value: any }[];
  /** Resource name (e.g. "customers") or an imported resource definition. */
  resource?: string | Resource | any;
  /** Query filters sent to the resource endpoint before options are built. */
  optionFilters?: Record<string, any>;
  /** JavaScript predicate deciding which records may appear in the dropdown. */
  optionFilter?: string;
}

export type DataTableTotalType = boolean | 'sum' | 'avg' | ((data: any[]) => React.ReactNode);

export interface DataTableColumnConfig {
  header?: string;
  title?: string;
  label?: string;
  dataIndex?: string;
  key?: string;
  align?: 'left' | 'center' | 'right';
  format?: 'number' | 'currency';
  type?: 'number' | 'currency';
  currency?: string | boolean;
  compact?: boolean;
  decimals?: number;
  total?: DataTableTotalType;
  totalLabel?: string;
  render?: (val: any, record: any, index: number) => React.ReactNode;
  [key: string]: any;
}

interface DataTableProps {
  endpoint: string;
  columns: (DataTableColumnConfig | any)[];
  filters?: DataTableFilter[];
  title?: string;
  rowKey?: string;
  params?: Record<string, any>;
  pageSize?: number;
  showTotal?: boolean;
  totalScope?: 'all' | 'page';
}

export default function DataTable({
  endpoint,
  columns,
  filters = [],
  title,
  rowKey = 'id',
  params = {},
  pageSize = 10,
  showTotal,
  totalScope = 'all',
}: DataTableProps) {
  const [data, setData] = useState<any[]>([]);
  const [summaryData, setSummaryData] = useState<Record<string, any> | null>(null);
  const [loading, setLoading] = useState(false);
  const [filterValues, setFilterValues] = useState<Record<string, any>>({});
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearchTerm, setDebouncedSearchTerm] = useState('');
  const [resourceOptions, setResourceOptions] = useState<Record<string, ResourceOption[]>>({});
  const [optionsLoading, setOptionsLoading] = useState<Record<string, boolean>>({});

  // Stable signature so the option loader does not re-run on every render.
  const serializedResourceFilters = JSON.stringify(
    (filters || []).map((f) => [
      f.name,
      f.type,
      typeof f.resource === 'string' ? f.resource : f.resource?.name,
      f.optionFilters || null,
      f.optionFilter || null,
      Boolean(f.options),
    ])
  );

  // Load dropdown options for resource-backed select filters. Static `options`
  // always take precedence. `selectableWhen` is intentionally not applied here:
  // it scopes what may be linked in CRUD forms, not what may be reported on.
  useEffect(() => {
    let isMounted = true;
    const resourceFilters = (filters || []).filter(
      (f) => f.type === 'select' && !f.options && f.resource
    );

    if (resourceFilters.length === 0) {
      setResourceOptions({});
      setOptionsLoading({});
      return () => {
        isMounted = false;
      };
    }

    setOptionsLoading(
      resourceFilters.reduce<Record<string, boolean>>((acc, f) => {
        acc[f.name] = true;
        return acc;
      }, {})
    );

    const loadOptions = async () => {
      const entries: Array<[string, ResourceOption[]]> = await Promise.all(
        resourceFilters.map(async (f): Promise<[string, ResourceOption[]]> => {
          const resource = resolveResource(f.resource);
          if (!resource) return [f.name, []];

          try {
            const records = await loadResourceRecords(resource, f.optionFilters);
            const predicate = typeof f.optionFilter === 'string' ? f.optionFilter.trim() : '';
            const available = predicate
              ? filterSelectableRecords(records, {
                  type: 'select',
                  name: f.name,
                  optionFilter: predicate,
                })
              : records;
            return [f.name, toResourceOptions(available, resource)];
          } catch (error) {
            console.warn(`[DataTable] Could not load options for filter "${f.name}":`, error);
            return [f.name, []];
          }
        })
      );

      if (isMounted) {
        setResourceOptions(Object.fromEntries(entries));
        setOptionsLoading(
          resourceFilters.reduce<Record<string, boolean>>((acc, f) => {
            acc[f.name] = false;
            return acc;
          }, {})
        );
      }
    };

    loadOptions();

    return () => {
      isMounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serializedResourceFilters]);

  // Debounce search term changes to prevent spamming requests on typing
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearchTerm(searchTerm);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  const serializedParams = JSON.stringify(params);
  const serializedFilters = JSON.stringify(filterValues);

  useEffect(() => {
    let isMounted = true;

    const fetchData = async () => {
      try {
        setLoading(true);
        const queryParams = new URLSearchParams();

        // Attach params prop
        Object.entries(params).forEach(([k, v]) => {
          if (v !== undefined && v !== null && v !== '') {
            queryParams.append(k, String(v));
          }
        });

        // Attach filter values
        Object.entries(filterValues).forEach(([k, v]) => {
          if (v !== undefined && v !== null && v !== '') {
            if (Array.isArray(v)) {
              if (v[0] !== undefined && v[0] !== '') {
                queryParams.append(`filters[${k}][0]`, String(v[0]));
              }
              if (v[1] !== undefined && v[1] !== '') {
                queryParams.append(`filters[${k}][1]`, String(v[1]));
              }
            } else {
              queryParams.append(`filters[${k}]`, String(v));
            }
          }
        });

        if (debouncedSearchTerm) {
          queryParams.append('search', debouncedSearchTerm);
        }

        // Clean leading /api or api/ from endpoint so apiService baseURL does not create /api/api/
        const normalizedEndpoint = endpoint.replace(/^\/?api(\/|$)/, '/');
        const queryString = queryParams.toString();
        const url = `${normalizedEndpoint}${queryString ? (normalizedEndpoint.includes('?') ? '&' : '?') + queryString : ''}`;
        const res = await apiService.get(url);

        if (isMounted) {
          const items = Array.isArray(res) ? res : (res?.data || res?.items || []);
          setData(items);
          if (res && !Array.isArray(res)) {
            setSummaryData(res.summary || res.totals || res.total || null);
          } else {
            setSummaryData(null);
          }
        }
      } catch (err) {
        if (isMounted) {
          console.error('Error fetching DataTable data:', err);
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    fetchData();

    return () => {
      isMounted = false;
    };
  }, [endpoint, serializedFilters, debouncedSearchTerm, serializedParams]);

  const handleReload = () => {
    // Manually trigger a re-fetch by updating state or invoking reload
    const queryParams = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') queryParams.append(k, String(v));
    });
    Object.entries(filterValues).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') {
        if (Array.isArray(v)) {
          if (v[0]) queryParams.append(`filters[${k}][0]`, String(v[0]));
          if (v[1]) queryParams.append(`filters[${k}][1]`, String(v[1]));
        } else {
          queryParams.append(`filters[${k}]`, String(v));
        }
      }
    });
    if (debouncedSearchTerm) queryParams.append('search', debouncedSearchTerm);
    const normalizedEndpoint = endpoint.replace(/^\/?api(\/|$)/, '/');
    const queryString = queryParams.toString();
    const url = `${normalizedEndpoint}${queryString ? (normalizedEndpoint.includes('?') ? '&' : '?') + queryString : ''}`;

    setLoading(true);
    apiService.get(url)
      .then((res) => {
        const items = Array.isArray(res) ? res : (res?.data || res?.items || []);
        setData(items);
        if (res && !Array.isArray(res)) {
          setSummaryData(res.summary || res.totals || res.total || null);
        } else {
          setSummaryData(null);
        }
      })
      .catch((err) => console.error('Error fetching DataTable data:', err))
      .finally(() => setLoading(false));
  };

  const handleFilterChange = (filterName: string, value: any) => {
    setFilterValues((prev) => ({
      ...prev,
      [filterName]: value,
    }));
  };

  const handleReset = () => {
    setFilterValues({});
    setSearchTerm('');
  };

  const resolvedColumns = (columns || []).map((col: any) => {
    const title = col.header || col.title || col.label;
    const isNumeric = Boolean(
      col.currency ||
      col.format === 'currency' ||
      col.format === 'number' ||
      col.type === 'number' ||
      col.type === 'currency'
    );

    let render = col.render;
    if (!render) {
      if (col.currency || col.format === 'currency' || col.type === 'currency') {
        const symbol = typeof col.currency === 'string' ? col.currency : '$';
        render = (val: any) =>
          formatCurrency(val, symbol, {
            compact: Boolean(col.compact),
            decimals: col.decimals
          });
      } else if (col.format === 'number' || col.type === 'number') {
        render = (val: any) =>
          formatNumber(val, {
            compact: Boolean(col.compact),
            decimals: col.decimals
          });
      }
    }

    return {
      ...col,
      title,
      align: col.align || (isNumeric ? 'right' : 'left'),
      ...(render ? { render } : {})
    };
  });

  return (
    <Card
      title={title}
      extra={
        <Button icon={<ReloadOutlined />} onClick={handleReload}>
          Refresh
        </Button>
      }
      style={{ marginBottom: 24 }}
    >
      {(filters.length > 0 || true) && (
        <Space wrap style={{ marginBottom: 16 }}>
          <Input
            placeholder="Search records..."
            prefix={<SearchOutlined />}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={{ width: 200 }}
            allowClear
          />

          {filters.map((f) => {
            if (f.type === 'select') {
              const opts = Array.isArray(f.options)
                ? f.options
                : f.options
                ? Object.entries(f.options).map(([val, label]) => ({ label: String(label), value: val }))
                : resourceOptions[f.name] || [];
              return (
                <Select
                  key={f.name}
                  placeholder={f.placeholder || f.label || `Select ${f.name}`}
                  value={filterValues[f.name]}
                  onChange={(val) => handleFilterChange(f.name, val)}
                  options={opts}
                  loading={optionsLoading[f.name]}
                  showSearch
                  optionFilterProp="label"
                  allowClear
                  style={{ minWidth: 160 }}
                />
              );
            }

            if (f.type === 'dateRange') {
              return (
                <DatePicker.RangePicker
                  key={f.name}
                  value={filterValues[f.name]}
                  onChange={(dates, dateStrings) => handleFilterChange(f.name, dateStrings)}
                />
              );
            }

            return (
              <Input
                key={f.name}
                placeholder={f.placeholder || f.label || f.name}
                value={filterValues[f.name]}
                onChange={(e) => handleFilterChange(f.name, e.target.value)}
                style={{ width: 160 }}
                allowClear
              />
            );
          })}

          <Button onClick={handleReset}>Clear</Button>
        </Space>
      )}

      <Table
        columns={resolvedColumns}
        dataSource={data}
        rowKey={rowKey}
        loading={loading}
        pagination={{ pageSize, showSizeChanger: true }}
        summary={(pageData) => {
          const hasExplicitTotalCol = (columns || []).some((col: any) => col.total || col.totalLabel);
          const shouldRenderSummary = showTotal || Boolean(summaryData) || hasExplicitTotalCol;
          if (!shouldRenderSummary) return null;

          const dataset = totalScope === 'page' ? pageData : data;

          return (
            <Table.Summary fixed>
              <Table.Summary.Row style={{ fontWeight: 600, background: '#fafafa' }}>
                {resolvedColumns.map((col: any, index: number) => {
                  const fieldKey = col.dataIndex || col.key;
                  let cellContent: React.ReactNode = null;

                  if (col.totalLabel) {
                    cellContent = col.totalLabel;
                  } else if (index === 0 && !hasExplicitTotalCol && !col.total) {
                    cellContent = 'Total';
                  } else if (typeof col.total === 'function') {
                    cellContent = col.total(dataset);
                  } else if (summaryData && fieldKey && summaryData[fieldKey] !== undefined) {
                    const rawVal = summaryData[fieldKey];
                    if (col.currency || col.format === 'currency' || col.type === 'currency') {
                      const symbol = typeof col.currency === 'string' ? col.currency : '$';
                      cellContent = formatCurrency(rawVal, symbol, {
                        compact: Boolean(col.compact),
                        decimals: col.decimals,
                      });
                    } else if (col.format === 'number' || col.type === 'number') {
                      cellContent = formatNumber(rawVal, {
                        compact: Boolean(col.compact),
                        decimals: col.decimals,
                      });
                    } else {
                      cellContent = rawVal;
                    }
                  } else if (col.total === 'avg' && fieldKey) {
                    const validNums = dataset
                      .map((row: any) => Number(row[fieldKey]))
                      .filter((val: number) => !isNaN(val));
                    const avg = validNums.length > 0 ? validNums.reduce((acc, curr) => acc + curr, 0) / validNums.length : 0;
                    if (col.currency || col.format === 'currency' || col.type === 'currency') {
                      const symbol = typeof col.currency === 'string' ? col.currency : '$';
                      cellContent = formatCurrency(avg, symbol, {
                        compact: Boolean(col.compact),
                        decimals: col.decimals,
                      });
                    } else {
                      cellContent = formatNumber(avg, {
                        compact: Boolean(col.compact),
                        decimals: col.decimals,
                      });
                    }
                  } else if ((col.total === true || col.total === 'sum') && fieldKey) {
                    const sum = dataset.reduce((acc: number, row: any) => {
                      const val = Number(row[fieldKey]);
                      return acc + (isNaN(val) ? 0 : val);
                    }, 0);

                    if (col.currency || col.format === 'currency' || col.type === 'currency') {
                      const symbol = typeof col.currency === 'string' ? col.currency : '$';
                      cellContent = formatCurrency(sum, symbol, {
                        compact: Boolean(col.compact),
                        decimals: col.decimals,
                      });
                    } else {
                      cellContent = formatNumber(sum, {
                        compact: Boolean(col.compact),
                        decimals: col.decimals,
                      });
                    }
                  }

                  return (
                    <Table.Summary.Cell
                      key={fieldKey || index}
                      index={index}
                      align={col.align || 'left'}
                    >
                      {cellContent}
                    </Table.Summary.Cell>
                  );
                })}
              </Table.Summary.Row>
            </Table.Summary>
          );
        }}
      />
    </Card>
  );
}
