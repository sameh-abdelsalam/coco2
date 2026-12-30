import { canEdit } from '@/lib/permissions';
import { useState } from 'react';
import { Card } from '@/components/ui/card';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Contact, Pencil, Phone, ShoppingBag, Star, Trash2, UserRound } from 'lucide-react';
import { WhatsAppIcon } from '@/components/common/BrandIcons';
import { AccordionFields, ConfirmDialog, DetailsTable, StatusNote } from '@/components/data-table';
import { OrderLink } from '@/components/data-table/record-no';
import { RecordNotFound } from '@/components/common/form';
import { DetailsHeader, detailsDangerBtn, detailsPrimaryBtn, detailsSecondaryBtn } from '@/components/common/details-header';
import { PlatformBadge, TierBadge } from '@/components/common/tier-badge';
import { useTierTexts } from '@/lib/customer-tier';
import { useCollection } from '@/lib/collection';
import { countWords } from '@/lib/count-words';
import { settingsStore } from '@/lib/settings-store';
import { blockedText, customersStore, deleteCustomers, isCustomerBlocked } from '@/lib/customers-store';
import { reportFailure } from '@/lib/api/records';
import { notify } from '@/lib/notify';
import { formatMoney as money } from '@/lib/money';
import { telLink, whatsappLink } from '@/lib/phone';
import { useCustomerOrders } from './use-customer-orders';
import { BlockCustomerButton } from './BlockCustomerButton';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { showOrderDate } from '@/lib/order-dates';
import { DateLines } from '@/components/common/DateLines';

/**
 * Full page of one customer at /customers/<id> (owner, 2026-12-01, laid out like the order's page):
 * contact and address, the delivery rating and what it needs before shipping, the totals, and the
 * customer's orders, each number opening its order.
 */
export function CustomerDetailsPage({ customerId }: { customerId?: string }) {
  const tierTexts = useTierTexts();
  const navigate = useNavigate();
  const [customers] = useCollection(customersStore);
  const [[settings]] = useCollection(settingsStore);
  const customer = customers.find((c) => c.id === customerId);
  const orders = useCustomerOrders(customer?.phone);
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (!customer) {
    return <RecordNotFound message="هذا العميل غير موجود. ربما حُذف." backLabel="العودة إلى العملاء" onBack={() => navigate('/customers')} />;
  }
  const c = customer;
  const tier = c.rating?.tier ?? 'new';

  return (
    <div className="space-y-3 pb-8">
      <DetailsHeader
        media={
          <span className="w-10 h-10 rounded-icon bg-[var(--c-brand-soft)] border border-[var(--c-line)] flex items-center justify-center text-[var(--c-brand)]">
            <UserRound className="w-5 h-5" />
          </span>
        }
        title={c.name}
        subtitle={
          <>
            <span dir="ltr" className="font-mono">
              {c.number}
            </span>
            {c.lastOrderDate ? ` - آخر طلب ${showOrderDate(c.lastOrderDate)}` : ''}
          </>
        }
        actions={
          <>
            {canEdit('customers') && (
              <button type="button" onClick={() => navigate(`/customers/${c.id}/edit`)} className={detailsPrimaryBtn}>
                <Pencil className="w-3.5 h-3.5" />
                تعديل العميل
              </button>
            )}
            {c.hasWhatsApp && (
              <a href={whatsappLink(c.phone)} target="_blank" rel="noreferrer" className={detailsSecondaryBtn}>
                <WhatsAppIcon className="w-3.5 h-3.5 text-[#25D366]" />
                واتساب
              </a>
            )}
            <a href={telLink(c.phone)} className={detailsSecondaryBtn}>
              <Phone className="w-3.5 h-3.5" />
              اتصال
            </a>
            <BlockCustomerButton customer={c} />
            {canEdit('customers') && (
              <button type="button" onClick={() => setConfirmDelete(true)} className={detailsDangerBtn}>
                <Trash2 className="w-3.5 h-3.5" />
                حذف
              </button>
            )}
          </>
        }
      >
        <AccordionFields
          fields={[
            { label: 'التقييم', value: <TierBadge rating={c.rating} compact /> },
            { label: 'على المنصة', value: <PlatformBadge rating={c.platform} /> },
            { label: 'عدد الطلبات', value: String(c.ordersCount ?? 0) },
            { label: 'إجمالي المشتريات', value: money(c.totalSpent ?? 0) },
            { label: 'طلبات مفتوحة', value: String(c.openOrders ?? 0) },
          ]}
        />
        {isCustomerBlocked(c) && <StatusNote tone="danger" icon={AlertTriangle} text={blockedText(c)} />}
      </DetailsHeader>

      <div className="space-y-3">
        <Card icon={Contact} title="بيانات التواصل والتوصيل" description="الأرقام والعنوان المحفوظة للعميل.">
          <AccordionFields
            fields={[
              { label: 'الاسم', value: c.name },
              { label: 'الموبايل', value: c.phone, ltr: true },
              { label: 'موبايل إضافي', value: c.altPhone || '-', ltr: true },
              { label: 'عليه واتساب', value: c.hasWhatsApp ? 'نعم' : 'لا' },
              { label: 'المحافظة', value: c.governorate || '-' },
              { label: 'العنوان', value: c.address || 'غير متوفر' },
            ]}
          />
          {c.notes && <p className="text-xs text-[var(--c-text-2)] leading-relaxed">ملاحظات: {c.notes}</p>}
        </Card>

        <Card icon={Star} title="تقييم العميل" description="كيف استلم العميل طلباته، وما يلزم قبل شحن طلبه القادم.">
          <AccordionFields
            fields={[
              { label: 'استلم', value: String(c.rating?.delivered ?? c.deliveredOrders ?? 0) },
              { label: 'رفض', value: String(c.rating?.refused ?? c.refusedOrders ?? 0) },
              { label: 'أرجع', value: String(c.rating?.returned ?? c.returnedOrders ?? 0) },
              { label: 'نسبة الاستلام', value: c.rating?.rate == null ? 'عميل جديد' : `${c.rating.rate}%` },
              { label: 'نسبة الإرجاع', value: `${c.rating?.returnRate ?? 0}%` },
              { label: 'المطلوب قبل الشحن', value: tierTexts.action(tier) },
            ]}
          />
          <p className={tier === 'critical' ? 'text-xs text-rose-700' : 'text-xs text-[var(--c-text-2)]'}>
            {tierTexts.advice(tier)} تُحسب النسبة من أحدث الطلبات المنتهية (حتى {settings.orderFlow.rateWindowOrders ?? 10}) خلال{' '}
            {countWords(settings.orderFlow.rateWindowMonths ?? 12, 'month', true)}، ويُحسب الطلب المرتجع كطلب مستلم.
          </p>
        </Card>

        <Card icon={ShoppingBag} title="طلبات العميل" description="أحدث طلبات العميل، الأحدث أولًا. رقم الطلب يفتحه.">
          {orders === null ? (
            <div className="flex justify-center py-6">
              <DotsSpinner />
            </div>
          ) : orders === 'failed' ? (
            <p className="text-xs text-rose-700 text-center py-4">تعذّر تحميل طلبات العميل. أعد فتح الصفحة للمحاولة مرة أخرى.</p>
          ) : orders.length === 0 ? (
            <p className="text-xs text-[var(--c-muted)] text-center py-4">لا توجد طلبات لهذا العميل بعد.</p>
          ) : (
            <DetailsTable
              headers={['رقم الطلب', 'التاريخ', 'المبلغ', 'الحالة']}
              rows={orders.map((o) => [
                <OrderLink orderNumber={o.orderNumber} />,
                <span className="text-[var(--c-text-2)]">
                  <DateLines text={showOrderDate(o.date)} />
                </span>,
                money(o.total),
                <span className="text-[var(--c-text-2)]">{o.deliveryStatusLabel}</span>,
              ])}
            />
          )}
        </Card>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        destructive
        title={`حذف ${c.name}`}
        description={<>سيتم حذف العميل {c.name} نهائيًا، وتبقى طلباته كما هي. لا يمكن التراجع عن هذا الإجراء.</>}
        confirmLabel="حذف العميل"
        doneMessage={false}
        onConfirm={() => {
          setConfirmDelete(false);
          // Success and leaving the page wait for the server: a refused delete keeps the customer here.
          void deleteCustomers([c.id]).then((e) => {
            if (e) return reportFailure(e);
            notify.success('تم حذف العميل');
            navigate('/customers');
          });
        }}
        onCancel={() => setConfirmDelete(false)}
      />
    </div>
  );
}
