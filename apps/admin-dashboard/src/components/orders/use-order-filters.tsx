import { urlSearch } from '@/lib/record-numbers';
import { useMemo, useState } from 'react';
import type { DateRange } from 'react-day-picker';
import { Calendar as CalendarIcon, CreditCard, UserCheck, Users, Wallet } from 'lucide-react';
import { formatDateRange } from '@/components/ui/floating-range-calendar';
import { useActiveFilters } from '@/components/data-table';
import type { FilterDef } from '@/components/common/ModulePage';
import { OrderPeriodPanel } from './OrderPeriodPanel';
import {
  ASSIGNEE_BUTTON_LABELS,
  ASSIGNEE_FILTER_OPTIONS,
  CUSTOMER_STATUS_BUTTON_LABELS,
  CUSTOMER_STATUS_FILTER_OPTIONS,
  PAYMENT_METHOD_BUTTON_LABELS,
  PAYMENT_METHOD_FILTER_OPTIONS,
  PAYMENT_STATUS_FILTER_OPTIONS,
  PERIOD_PRESETS,
  rangeForPeriod,
  type OrderFilterValues,
} from './orders-list-config';

/**
 * State of the orders list filters: status tab, the five filter-card filters and the search.
 * Returns the filter definitions for the shared FiltersCard and the values used to match orders.
 * Every filter starts at "all", so opening the page shows every order.
 */
export function useOrderFilters() {
  // The sidebar counter opens the list on a tab with ?tab=.
  const [statusId, setStatusId] = useState(() => new URLSearchParams(window.location.search).get('tab') ?? 'all');
  const [period, setPeriod] = useState('all');
  const [range, setRange] = useState<DateRange | undefined>();
  const [paymentStatus, setPaymentStatus] = useState('all');
  const [paymentMethod, setPaymentMethod] = useState('all');
  const [assignee, setAssignee] = useState('all');
  const [customerStatus, setCustomerStatus] = useState('all');
  const [search, setSearch] = useState(urlSearch);

  const reset = () => {
    setStatusId('all');
    setPeriod('all');
    setRange(undefined);
    setPaymentStatus('all');
    setPaymentMethod('all');
    setAssignee('all');
    setCustomerStatus('all');
    setSearch('');
  };

  const { activeCount, hasActive } = useActiveFilters([
    { key: 'status', value: statusId, defaultValue: 'all' },
    { key: 'period', value: period, defaultValue: 'all' },
    { key: 'paymentStatus', value: paymentStatus, defaultValue: 'all' },
    { key: 'paymentMethod', value: paymentMethod, defaultValue: 'all' },
    { key: 'assignee', value: assignee, defaultValue: 'all' },
    { key: 'customerStatus', value: customerStatus, defaultValue: 'all' },
    { key: 'search', value: search, defaultValue: '' },
  ]);

  const periodLabel =
    period === 'custom' && range?.from ? formatDateRange(range) : (PERIOD_PRESETS.find((p) => p.id === period)?.label ?? 'كل الفترات');

  const filterDefs: FilterDef[] = [
    {
      id: 'period',
      label: 'الفترة',
      icon: CalendarIcon,
      value: period,
      defaultValue: 'all',
      valueLabel: periodLabel,
      options: PERIOD_PRESETS,
      onChange: setPeriod,
      renderPanel: () => (
        <OrderPeriodPanel
          period={period}
          range={range}
          onPreset={(id) => {
            setPeriod(id);
            setRange(rangeForPeriod(id));
          }}
          onCustom={(r) => {
            setRange(r);
            setPeriod('custom');
          }}
        />
      ),
    },
    {
      id: 'paymentStatus',
      label: 'حالة الدفع',
      panelLabel: 'تحديد حالة الدفع',
      icon: CreditCard,
      value: paymentStatus,
      options: PAYMENT_STATUS_FILTER_OPTIONS,
      onChange: setPaymentStatus,
    },
    {
      id: 'paymentMethod',
      label: 'طريقة الدفع',
      panelLabel: 'تحديد طريقة الدفع',
      icon: Wallet,
      value: paymentMethod,
      valueLabel: PAYMENT_METHOD_BUTTON_LABELS[paymentMethod] ?? 'الكل',
      options: PAYMENT_METHOD_FILTER_OPTIONS,
      onChange: setPaymentMethod,
    },
    {
      id: 'assignee',
      label: 'المسؤول',
      panelLabel: 'تحديد المسؤول',
      icon: UserCheck,
      value: assignee,
      valueLabel: ASSIGNEE_BUTTON_LABELS[assignee] ?? 'كل المسؤولين',
      options: ASSIGNEE_FILTER_OPTIONS,
      onChange: setAssignee,
    },
    {
      id: 'customerStatus',
      label: 'حالة العميل',
      panelLabel: 'تحديد حالة العميل',
      icon: Users,
      value: customerStatus,
      valueLabel: CUSTOMER_STATUS_BUTTON_LABELS[customerStatus] ?? 'كل الحالات',
      options: CUSTOMER_STATUS_FILTER_OPTIONS,
      onChange: setCustomerStatus,
      className: 'col-span-2 sm:col-span-1',
    },
  ];

  const values = useMemo<OrderFilterValues>(
    () => ({ statusId, paymentStatus, paymentMethod, customerStatus, search }),
    [statusId, paymentStatus, paymentMethod, customerStatus, search],
  );

  return { values, filterDefs, statusId, setStatusId, search, setSearch, reset, activeCount, hasActive };
}
