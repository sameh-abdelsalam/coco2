// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SecretKeysCard } from '../SecretKeysCard';

const createSecretKey = vi.fn(async () => ({ secret: 'sk_live_fresh' }));
vi.mock('@/lib/api/store-connection-api', () => ({
  createSecretKey: (...a: unknown[]) => createSecretKey(...(a as [])),
  revokeSecretKey: vi.fn(),
}));

afterEach(cleanup);

describe('SecretKeysCard', () => {
  it('a fresh key blocks creating another until it is hidden', async () => {
    render(<SecretKeysCard keys={[]} onChange={async () => {}} />);
    const button = screen.getByRole('button', { name: /إنشاء/ });
    fireEvent.click(button);
    fireEvent.click(button);
    await waitFor(() => expect(screen.getByText(/انسخ المفتاح الآن/)).toBeTruthy());
    expect(createSecretKey).toHaveBeenCalledOnce();
    expect((button as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: /أخفِ المفتاح/ }));
    expect((button as HTMLButtonElement).disabled).toBe(false);
  });
});
