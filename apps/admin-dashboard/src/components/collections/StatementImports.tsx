import { ImportButton } from '@/components/common/ImportDialog';
import { useCarriers } from '@/components/shipping/use-carriers';
import { statementImportSpec } from './statement-import';

/** One button for each company linked by API: its collection statement as it is, matched to the orders. */
export function StatementImports() {
  const linked = (useCarriers().data ?? []).filter((c) => c.connections.length > 0);
  if (linked.length === 0) return null;
  return (
    <div className="flex flex-wrap justify-end gap-2">
      {linked.map((c) => (
        <ImportButton key={c.id} spec={{ ...statementImportSpec(c.id, c.name), button: `استيراد كشف تحصيل ${c.name}` }} />
      ))}
    </div>
  );
}
