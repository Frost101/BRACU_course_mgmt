'use client';

import { createContext, useContext, type AriaAttributes } from 'react';

export type FieldControl = {
  id: string;
  describedBy: string | undefined;
  invalid: boolean;
};

export const FieldContext = createContext<FieldControl | null>(null);

type ControlOverrides = { id?: string; 'aria-describedby'?: string; 'aria-invalid'?: AriaAttributes['aria-invalid'] };

/** Attributes a form control takes from its surrounding Field. Props passed to the control win. */
export function useFieldControl(overrides: ControlOverrides): {
  id: string | undefined;
  'aria-describedby': string | undefined;
  'aria-invalid': AriaAttributes['aria-invalid'];
} {
  const field = useContext(FieldContext);
  return {
    id: overrides.id ?? field?.id,
    'aria-describedby': overrides['aria-describedby'] ?? field?.describedBy,
    'aria-invalid': overrides['aria-invalid'] ?? (field?.invalid ? true : undefined),
  };
}
