import { describe, expect, it } from 'vitest';
import { audiencePhone } from '../AudiencesCard';
import { campaignLink } from '../CampaignLinkCard';

describe('audiencePhone', () => {
  it('normalizes every stored form to one international number', () => {
    for (const p of ['01012345678', '+201012345678', '00201012345678', '201012345678', '٠١٠١٢٣٤٥٦٧٨'])
      expect(audiencePhone(p)).toBe('201012345678');
  });
});

describe('campaignLink', () => {
  const params = new URLSearchParams({ utm_source: 'facebook' });
  it('never invents a store address and never doubles the scheme', () => {
    expect(campaignLink('', params)).toBe('');
    expect(campaignLink('https://shop.example.com/', params)).toBe('https://shop.example.com/?utm_source=facebook');
    expect(campaignLink('shop.example.com', params)).toBe('https://shop.example.com/?utm_source=facebook');
  });
});
