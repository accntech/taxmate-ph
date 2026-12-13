import type { Component } from "svelte";

export type FilterOption = {
  value: string;
  label: string;
  description?: string;
};
export type FilterValue = string | string[] | null;
export type FilterDescriptor = {
  id: string;
  label: string;
  icon?: Component<any>;
  mode: "single" | "multi";
  /** A required single choice cannot be toggled off. */
  required?: boolean;
  options: FilterOption[];
  emptyLabel?: string;
  searchable?: boolean;
  searchPlaceholder?: string;
};

function cloneFilterValue(value: FilterValue | undefined): FilterValue {
  return Array.isArray(value) ? [...value] : (value ?? null);
}

/** Each opening starts a separate draft; changing it never mutates applied values. */
export function cloneFilterValues(
  descriptors: FilterDescriptor[],
  values: Record<string, FilterValue>,
): Record<string, FilterValue> {
  const next: Record<string, FilterValue> = {};
  for (const descriptor of descriptors) {
    next[descriptor.id] = cloneFilterValue(values[descriptor.id]);
  }
  return next;
}

export function toggleFilterValue(
  descriptor: FilterDescriptor,
  current: FilterValue | undefined,
  value: string,
): FilterValue {
  if (descriptor.mode === "single") return !descriptor.required && current === value ? null : value;
  const selected = Array.isArray(current) ? current : [];
  return selected.includes(value)
    ? selected.filter((item) => item !== value)
    : [...selected, value];
}

/** Applying one detail section changes only that filter. */
export function filterPatch(
  descriptor: FilterDescriptor,
  picked: Record<string, FilterValue>,
): Record<string, FilterValue> {
  return { [descriptor.id]: cloneFilterValue(picked[descriptor.id]) };
}
