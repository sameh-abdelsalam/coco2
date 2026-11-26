// Which variant the customer picked on the product page. koko variant names are "main / sub",
// so the page shows up to two rows of choices: the main ones, then the sub ones of that main.

import { useEffect, useState } from 'react';
import {
  findVariant,
  isBuyable,
  mainOptions,
  subOptions,
  WebsiteProduct,
} from '../../services/productService';

export function useVariantChoice(product: WebsiteProduct) {
  const mains = mainOptions(product);
  const firstBuyable = product.variants.find(isBuyable) || product.variants[0];
  const [main, setMainState] = useState(firstBuyable?.main || '');
  const [sub, setSub] = useState(firstBuyable?.sub || '');

  useEffect(() => {
    setMainState(firstBuyable?.main || '');
    setSub(firstBuyable?.sub || '');
    // A new product resets the choice.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product.id]);

  const subs = subOptions(product, main);

  /** Picking a main keeps the same sub when it exists, else the first available one. */
  const setMain = (value: string) => {
    setMainState(value);
    const nextSubs = subOptions(product, value);
    if (nextSubs.length === 0) setSub('');
    else if (!nextSubs.includes(sub)) {
      setSub(nextSubs.find((s) => isBuyable(findVariant(product, value, s))) || nextSubs[0]);
    }
  };

  const variant = product.hasVariants
    ? findVariant(product, main, subs.length > 0 ? sub : '')
    : product.variants[0];

  return {
    /** Shown only when the product really has variants. */
    showChoices: product.hasVariants && product.variants.length > 0,
    mains,
    subs,
    main,
    sub,
    setMain,
    setSub,
    variant,
    buyable: isBuyable(variant),
    mainAvailable: (m: string) => product.variants.some((v) => v.main === m && isBuyable(v)),
    subAvailable: (s: string) => isBuyable(findVariant(product, main, s)),
  };
}
