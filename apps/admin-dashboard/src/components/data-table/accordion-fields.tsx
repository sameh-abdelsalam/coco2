import type React from 'react';
import { DetailsTable, NotAvailable } from './details-table';

export interface AccordionField {
  label: string;
  value?: React.ReactNode;
  /** Render the value left-to-right (phone numbers). */
  ltr?: boolean;
}

/**
 * Label/value details (inside table accordions and on record pages): one bordered table with the
 * labels in its header row and the values under them (`DetailsTable`).
 */
export function AccordionFields({ fields }: { fields: AccordionField[] }) {
  const empty = (v: React.ReactNode) => v === undefined || v === null || v === '' || v === false;
  return (
    <DetailsTable
      headers={fields.map((f) => f.label)}
      rows={[
        fields.map((f, i) =>
          empty(f.value) ? (
            <NotAvailable key={`${f.label}-${i}`} />
          ) : (
            <span key={`${f.label}-${i}`} className="font-bold" dir={f.ltr ? 'ltr' : undefined}>
              {f.value}
            </span>
          ),
        ),
      ]}
    />
  );
}
