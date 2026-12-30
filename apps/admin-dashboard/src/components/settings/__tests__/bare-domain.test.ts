import { expect, it } from 'vitest';
import { isBareDomain } from '../CustomDomainPanel';

it('knows a registered domain from a sub domain, Egyptian ones too', () => {
  for (const d of ['example.com', 'example.eg', 'example.com.eg', 'example.co.uk']) expect(isBareDomain(d), d).toBe(true);
  for (const d of ['', 'example', 'shop.example.com', 'www.example.com.eg']) expect(isBareDomain(d), d).toBe(false);
});
