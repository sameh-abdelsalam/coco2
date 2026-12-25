import { useCollection } from '@/lib/collection';
import { integrationsStore } from '@/lib/integrations-store';
import { productsStore } from '@/lib/products-store';
import { settingsStore } from '@/lib/settings-store';
import { setupLeft } from '@/lib/setup';

/** The guided setup's saved state and the steps still to do, following every save live. */
export function useSetup() {
  const [[settings]] = useCollection(settingsStore);
  const [products] = useCollection(productsStore);
  const [apps] = useCollection(integrationsStore);
  return { state: settings.setup, left: setupLeft({ settings, products, apps }) };
}
