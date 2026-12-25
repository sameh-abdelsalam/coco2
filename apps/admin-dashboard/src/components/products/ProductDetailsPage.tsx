import { canEdit } from '@/lib/permissions';
import { countWords } from '@/lib/count-words';
import { useState } from 'react';
import { Card } from '@/components/ui/card';
import { useNavigate } from 'react-router-dom';
import { Images, Layers, Pencil, Store, Trash2, Truck } from 'lucide-react';
import { cn } from 'cn';
import { AccordionFields, ConfirmDialog, DetailsTable, VariantTag } from '@/components/data-table';
import { RecordNotFound } from '@/components/common/form';
import { DetailsHeader, detailsDangerBtn, detailsPrimaryBtn } from '@/components/common/details-header';
import { useCollection } from '@/lib/collection';
import { settingsStore } from '@/lib/settings-store';
import { deleteProducts, productsStore } from '@/lib/products-store';
import { STOCK_STATUSES, STOCK_TEXT_COLOR, productStock, stockStatusOf } from '@/lib/products-data';
import { reportFailure } from '@/lib/api/records';
import { notify } from '@/lib/notify';
import { formatMoney as money } from '@/lib/money';
import { ProductThumb } from './ProductCells';
import { priceLabel } from './products-list-config';
import { StockMovementsStep } from './StockMovementsStep';

const optionalMoney = (v?: number) => (v == null ? '-' : money(v));

/**
 * Full page of one product at /products/<id> (owner, 2026-12-01, laid out like the order's page):
 * price and stock at a glance, the images, every variant with all its prices, the store page
 * content, shipping size, and the stock movement log.
 */
export function ProductDetailsPage({ productId }: { productId?: string }) {
  const navigate = useNavigate();
  const [products] = useCollection(productsStore);
  useCollection(settingsStore); // the low stock limit lives there: redraw when it changes
  const product = products.find((p) => p.id === productId);
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (!product) {
    return <RecordNotFound message="هذا المنتج غير موجود. ربما حُذف." backLabel="العودة إلى المنتجات" onBack={() => navigate('/products')} />;
  }
  const p = product;
  const stock = productStock(p);
  const status = stockStatusOf(stock);
  const images = p.images?.length ? p.images : p.image ? [p.image] : [];
  const page = p.storePage;
  const dims = p.shipping;

  return (
    <div className="space-y-3 pb-8">
      <DetailsHeader
        media={<ProductThumb src={p.image} alt={p.name} />}
        title={p.name}
        subtitle={
          <>
            <span dir="ltr" className="font-mono">
              {p.number ?? p.code}
            </span>{' '}
            - {p.category}
          </>
        }
        actions={
          <>
            {canEdit('products') && (
              <button type="button" onClick={() => navigate(`/products/${p.id}/edit`)} className={detailsPrimaryBtn}>
                <Pencil className="w-3.5 h-3.5" />
                تعديل المنتج
              </button>
            )}
            {canEdit('products') && (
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
            { label: 'سعر البيع', value: priceLabel(p) },
            {
              label: 'المخزون',
              value: (
                <span className={STOCK_TEXT_COLOR[status]}>
                  {countWords(stock, 'piece')} - {STOCK_STATUSES.find((s) => s.id === status)?.label}
                </span>
              ),
            },
            { label: 'الحالة', value: p.status === 'draft' ? 'مسودة' : 'منشور في المتجر' },
            { label: 'كود المنتج', value: p.code, ltr: true },
          ]}
        />
      </DetailsHeader>

      <div className="space-y-3">
        {images.length > 0 && (
          <Card icon={Images} title="الصور" description="صور المنتج كما تظهر في المتجر، الأولى هي الرئيسية.">
            <div className="flex flex-wrap gap-2">
              {images.map((src) => (
                <img key={src} src={src} alt={p.name} loading="lazy" className="w-24 h-24 object-cover rounded-container border border-[var(--c-line)]" />
              ))}
            </div>
          </Card>
        )}

        <Card icon={Layers} title={p.hasVariants === false ? 'السعر والمخزون' : 'المتغيرات'} description="سعر البيع والسعر قبل الخصم وسعر الشراء والمخزون لكل متغير.">
          <DetailsTable
            headers={['المتغير', 'الكود (SKU)', 'سعر البيع', 'قبل الخصم', 'سعر الشراء', 'المخزون']}
            rows={p.variants.map((v) => [
              p.hasVariants === false ? 'أساسي' : <VariantTag name={v.name} />,
              <span dir="ltr" className="font-mono">
                {v.sku}
              </span>,
              money(v.price),
              optionalMoney(v.compareAtPrice),
              optionalMoney(v.costPrice),
              <span className={cn(STOCK_TEXT_COLOR[stockStatusOf(v.stock)])}>{v.stock}</span>,
            ])}
          />
        </Card>

        {(p.description || page?.subtitle || page?.shortDescription || page?.seoTitle || page?.seoDescription) && (
          <Card icon={Store} title="صفحة المنتج في المتجر" description="الوصف وما يظهر في جوجل.">
            <AccordionFields
              fields={[
                ...(page?.subtitle ? [{ label: 'العنوان الفرعي', value: page.subtitle }] : []),
                ...(page?.shortDescription ? [{ label: 'وصف قصير', value: page.shortDescription }] : []),
                ...(p.description ? [{ label: 'الوصف', value: p.description }] : []),
                { label: 'العنوان في جوجل', value: page?.seoTitle || p.name },
                { label: 'الوصف في جوجل', value: page?.seoDescription || page?.shortDescription || '-' },
              ]}
            />
          </Card>
        )}

        {dims && (dims.weight || dims.length || dims.width || dims.height) && (
          <Card icon={Truck} title="الشحن" description="الوزن والمقاس لحساب تكلفة الشحن.">
            <AccordionFields
              fields={[
                { label: 'الوزن', value: dims.weight ? `${dims.weight} جرام` : '-' },
                { label: 'الطول', value: dims.length ? `${dims.length} سم` : '-' },
                { label: 'العرض', value: dims.width ? `${dims.width} سم` : '-' },
                { label: 'الارتفاع', value: dims.height ? `${dims.height} سم` : '-' },
              ]}
            />
          </Card>
        )}

        <StockMovementsStep productId={p.id} />
      </div>

      <ConfirmDialog
        open={confirmDelete}
        destructive
        title={`حذف ${p.name}`}
        description={<>سيتم حذف المنتج {p.name} وكل متغيراته نهائيًا، وتبقى الطلبات القديمة باسمه. لا يمكن التراجع عن هذا الإجراء.</>}
        confirmLabel="حذف المنتج"
        doneMessage={false}
        onConfirm={() => {
          setConfirmDelete(false);
          // Success and leaving the page wait for the server: a refused delete keeps the product here.
          void deleteProducts([p.id]).then((e) => {
            if (e) return reportFailure(e);
            notify.success('تم حذف المنتج');
            navigate('/products');
          });
        }}
        onCancel={() => setConfirmDelete(false)}
      />
    </div>
  );
}
