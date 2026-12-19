import { vi, it, describe, beforeEach, expect } from 'vitest';
import { openmrsFetch, restBaseUrl } from '@openmrs/esm-framework';
import { ProviderDataSource } from './provider-datasource';

const mockOpenmrsFetch = vi.mocked(openmrsFetch);

const providers = (from: number, count: number) =>
  Array.from({ length: count }, (_, i) => ({ uuid: `uuid-${from + i}`, display: `Provider ${from + i}` }));

const backendNextUri = 'https://backend:8443/openmrs/ws/rest/v1/provider?v=custom:(uuid,display)&startIndex=50';
const proxiedNextUri = `${window.location.protocol}//${window.location.host}/openmrs/ws/rest/v1/provider?v=custom:(uuid,display)&startIndex=50`;

describe('ProviderDataSource', () => {
  let ds: ProviderDataSource;

  beforeEach(() => {
    mockOpenmrsFetch.mockReset();
    ds = new ProviderDataSource();
  });

  describe('fetchSingleItem', () => {
    it('fetches a single provider by UUID at the correct endpoint', async () => {
      const uuid = 'provider-uuid-1';
      const mockProvider = { uuid, display: 'Dr. Test' };
      mockOpenmrsFetch.mockResolvedValueOnce({ data: mockProvider } as any);

      const result = await ds.fetchSingleItem(uuid);

      expect(mockOpenmrsFetch).toHaveBeenCalledWith(`${restBaseUrl}/provider/${uuid}?v=custom:(uuid,display)`);
      expect(result).toEqual(mockProvider);
    });
  });

  describe('fetchData', () => {
    it('returns every provider when the server pages the results', async () => {
      mockOpenmrsFetch
        .mockResolvedValueOnce({
          data: { results: providers(0, 50), links: [{ rel: 'next', uri: backendNextUri }] },
        } as any)
        .mockResolvedValueOnce({ data: { results: providers(50, 4), links: [{ rel: 'prev', uri: '' }] } } as any);

      const result = await ds.fetchData(null);

      expect(result).toEqual(providers(0, 54));
      expect(mockOpenmrsFetch).toHaveBeenCalledTimes(2);
      expect(mockOpenmrsFetch).toHaveBeenNthCalledWith(1, `${restBaseUrl}/provider?v=custom:(uuid,display)`);
      expect(mockOpenmrsFetch).toHaveBeenNthCalledWith(2, proxiedNextUri);
    });

    it('fetches all providers when no search term is given', async () => {
      const mockProviders = [
        { uuid: 'uuid-1', display: 'Provider 1' },
        { uuid: 'uuid-2', display: 'Provider 2' },
      ];
      mockOpenmrsFetch.mockResolvedValueOnce({ data: { results: mockProviders } } as any);

      const result = await ds.fetchData(null);

      expect(mockOpenmrsFetch).toHaveBeenCalledWith(`${restBaseUrl}/provider?v=custom:(uuid,display)`);
      expect(result).toEqual(mockProviders);
    });

    it('appends the search term to the request URL when provided', async () => {
      mockOpenmrsFetch.mockResolvedValueOnce({ data: { results: [] } } as any);

      await ds.fetchData('john');

      expect(mockOpenmrsFetch).toHaveBeenCalledWith(`${restBaseUrl}/provider?v=custom:(uuid,display)&q=john`);
    });
  });
});
