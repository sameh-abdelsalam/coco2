import { describe, expect, it } from 'vitest';
import { subscribeNote } from '../StoresPage';

describe('subscribeNote', () => {
  it('never promises a blocked or stopped store returns by activating a plan', () => {
    expect(subscribeNote('blocked')).toContain('يبقى المتجر محظورًا');
    expect(subscribeNote('suspended')).toContain('يبقى المتجر متوقفًا');
    expect(subscribeNote('active')).toContain('يعود المتجر للعمل فورًا');
  });
});
