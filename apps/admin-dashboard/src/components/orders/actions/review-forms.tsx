import { useState } from 'react';
import { FieldError } from '@/components/common/form';
import { Switch } from '@/components/ui/switch';
import * as engine from '@/lib/order-flow/steps';
import type { ActionFormProps } from './action-form';

/** The three decisions on a held order (the suspect orders page and the order's own page). */
export function ReleaseForm({ order, errors, runRef }: ActionFormProps) {
  runRef.current = (actor) => engine.releaseOrder(order.id, actor);
  return (
    <div className="space-y-2 text-xs">
      <p className="text-[var(--c-text-2)]">يعود الطلب إلى الطلبات العادية ويبدأ تأكيده الآن.</p>
      <FieldError message={errors.form} />
    </div>
  );
}

export function MarkFakeForm({ order, errors, runRef }: ActionFormProps) {
  const [block, setBlock] = useState(false);
  runRef.current = (actor) => engine.markFake(order.id, block, actor);
  return (
    <div className="space-y-3 text-xs">
      <p className="text-[var(--c-text-2)]">يُلغى الطلب دون رسالة للعميل، ولا يُحسب في التقارير، ويمكن إعادة فتحه لاحقًا.</p>
      <Switch checked={block} onChange={setBlock} label="حظر رقم العميل" description="لا يقبل المتجر طلبات جديدة من هذا الرقم حتى يُلغى الحظر من صفحة العميل." />
      <FieldError message={errors.form} />
    </div>
  );
}

export function DropDuplicateForm({ order, errors, runRef }: ActionFormProps) {
  runRef.current = (actor) => engine.dropDuplicate(order.id, actor);
  return (
    <div className="space-y-2 text-xs">
      <p className="text-[var(--c-text-2)]">يُلغى هذا الطلب دون رسالة للعميل، ويبقى الطلب الأول {order.review?.duplicateOfNumber} كما هو.</p>
      <FieldError message={errors.form} />
    </div>
  );
}
