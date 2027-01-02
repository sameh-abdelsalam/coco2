import { useState } from 'react';
import { Printer, SunMoon } from 'lucide-react';
import { Chips, Field } from '@/components/common/form';
import { SettingFacts } from '@/components/common/SettingsSteps';
import { SearchSelect } from '@/components/common/SearchSelect';
import { Card } from '@/components/ui/card';
import { useColorMode } from '@/lib/color-mode';
import { SHEET_PAPERS, WAYBILL_PAPERS, loadPrintPrefs, savePrintPrefs, type PrintPrefs } from '@/lib/print/paper';

const choices = (papers: { id: string; label: string }[]) => papers.map((p) => ({ value: p.id, label: p.label }));

/** Settings > إعدادات هذا الجهاز: kept in this browser, so each choice is taken at once, as the header's sun and moon button. */
export function DeviceSettings() {
  const { light, toggle } = useColorMode();
  const [papers, setPapers] = useState(loadPrintPrefs);
  const choose = (p: Partial<PrintPrefs>) => {
    const next = { ...papers, ...p };
    savePrintPrefs(next);
    setPapers(next);
  };
  return (
    <div className="space-y-3">
      <Card icon={SunMoon} title="مظهر لوحة التحكم" description="أي مظهر تُعرض به لوحة التحكم على هذا الجهاز؟">
        <Chips
          label="المظهر"
          options={[
            { id: 'dark', label: 'داكن' },
            { id: 'light', label: 'فاتح' },
          ]}
          value={light ? 'light' : 'dark'}
          onChange={(id) => (id === 'light') !== light && toggle()}
        />
        <SettingFacts affects="هذا الجهاز فقط، ويُحفظ فور اختياره. أعضاء الفريق يختار كل منهم مظهره." />
      </Card>
      <Card icon={Printer} title="مقاسات ورق الطباعة" description="ما مقاس الورق في طابعة هذا الجهاز؟">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="ورق بوالص الشحن">
            <SearchSelect
              label="ورق بوالص الشحن"
              placeholder="ابحث عن مقاس"
              options={choices(WAYBILL_PAPERS)}
              value={papers.waybill}
              onChange={(v) => choose({ waybill: v as PrintPrefs['waybill'] })}
            />
          </Field>
          <Field label="ورق كشف المندوب">
            <SearchSelect
              label="ورق كشف المندوب"
              placeholder="ابحث عن مقاس"
              options={choices(SHEET_PAPERS)}
              value={papers.sheet}
              onChange={(v) => choose({ sheet: v as PrintPrefs['sheet'] })}
            />
          </Field>
        </div>
        <SettingFacts
          example="طابعة ملصقات حرارية: اختر «ملصق حراري 4×6 بوصة» فيظهر مختارًا في كل طباعة."
          affects="هذا الجهاز فقط، ويُحفظ فور اختياره. يمكن تغيير المقاس وقت الطباعة."
        />
      </Card>
    </div>
  );
}
