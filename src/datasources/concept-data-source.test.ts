import { beforeEach, describe, expect, it, vi } from 'vitest';
import { openmrsFetch, restBaseUrl } from '@openmrs/esm-framework';
import { ConceptDataSource } from './concept-data-source';

const mockOpenmrsFetch = vi.mocked(openmrsFetch);
const baseConceptRepresentation = 'custom:(uuid,display,conceptClass:(uuid,display))';
const codedConceptRepresentation =
  'custom:(uuid,display,conceptClass:(uuid,display),mappings:(conceptMapType:(uuid,display),conceptReferenceTerm:(code,conceptSource:(uuid))))';
const codedSetMemberRepresentation =
  'custom:(uuid,setMembers:(uuid,display,mappings:(conceptMapType:(uuid,display),conceptReferenceTerm:(code,conceptSource:(uuid)))))';
const sameAsConceptMapTypeUuid = '35543629-7d8c-11e1-909d-c80aa9edcf4e';

describe('ConceptDataSource', () => {
  let dataSource: ConceptDataSource;

  beforeEach(() => {
    mockOpenmrsFetch.mockReset();
    dataSource = new ConceptDataSource();
  });

  it('preserves search results without a mapping to the configured source', async () => {
    const sourceUuid = 'icd-11-source';
    const matchingConcept = {
      uuid: 'matching-concept',
      display: 'Cholera',
      conceptClass: { uuid: 'diagnosis-class' },
      mappings: [
        {
          conceptReferenceTerm: {
            code: '1A00',
            conceptSource: { uuid: sourceUuid },
          },
        },
      ],
    };
    const otherConcept = {
      uuid: 'other-concept',
      display: 'Other diagnosis',
      conceptClass: { uuid: 'diagnosis-class' },
      mappings: [
        {
          conceptReferenceTerm: {
            code: 'OTHER',
            conceptSource: { uuid: 'other-source' },
          },
        },
      ],
    };
    mockOpenmrsFetch.mockResolvedValueOnce({ data: { results: [matchingConcept, otherConcept] } } as any);

    const results = await dataSource.fetchData('cholera', {
      class: ['diagnosis-class'],
      conceptSourceUuid: sourceUuid,
    });

    expect(mockOpenmrsFetch).toHaveBeenCalledWith(
      `${restBaseUrl}/concept?name=cholera&searchType=fuzzy&class=diagnosis-class&v=${codedConceptRepresentation}`,
    );
    expect(results).toEqual([matchingConcept, otherConcept]);
  });

  it('prefers the SAME-AS terminology code without changing the persisted UUID or display', () => {
    const sourceUuid = 'icd-11-source';
    const concept = {
      uuid: 'diagnosis-uuid',
      display: 'Cholera',
      mappings: [
        {
          conceptMapType: {
            uuid: 'narrower-than-map-type',
            display: 'NARROWER-THAN',
          },
          conceptReferenceTerm: {
            code: '1A0Z',
            conceptSource: { uuid: sourceUuid },
          },
        },
        {
          conceptMapType: {
            uuid: sameAsConceptMapTypeUuid,
            display: 'SAME-AS',
          },
          conceptReferenceTerm: {
            code: '1A00',
            conceptSource: { uuid: sourceUuid },
          },
        },
      ],
    };

    expect(dataSource.toUuidAndDisplay(concept, { conceptSourceUuid: sourceUuid })).toEqual({
      ...concept,
      code: '1A00',
    });
  });

  it('falls back to the first mapping from the configured source', () => {
    const sourceUuid = 'icd-11-source';
    const concept = {
      uuid: 'diagnosis-uuid',
      display: 'Cholera',
      mappings: [
        {
          conceptMapType: {
            uuid: 'narrower-than-map-type',
            display: 'NARROWER-THAN',
          },
          conceptReferenceTerm: {
            code: '1A0Z',
            conceptSource: { uuid: sourceUuid },
          },
        },
      ],
    };

    expect(dataSource.toUuidAndDisplay(concept, { conceptSourceUuid: sourceUuid })).toEqual({
      ...concept,
      code: '1A0Z',
    });
  });

  it('omits the code when the concept has no mapping to the configured source', () => {
    const concept = {
      uuid: 'diagnosis-uuid',
      display: 'Typhoid arthritis',
      mappings: [],
    };

    expect(dataSource.toUuidAndDisplay(concept, { conceptSourceUuid: 'icd-11-source' })).toEqual(concept);
  });

  it('requests mappings when resolving a selected value for a configured source', async () => {
    const concept = { uuid: 'diagnosis-uuid', display: 'Cholera', mappings: [] };
    mockOpenmrsFetch.mockResolvedValueOnce({ data: concept } as any);

    const result = await dataSource.fetchSingleItem(concept.uuid, { conceptSourceUuid: 'icd-11-source' });

    expect(mockOpenmrsFetch).toHaveBeenCalledWith(
      `${restBaseUrl}/concept/${concept.uuid}?v=${codedConceptRepresentation}`,
    );
    expect(result).toEqual(concept);
  });

  it('requests mapped members from the configured concept set', async () => {
    const setMember = { uuid: 'diagnosis-uuid', display: 'Cholera', mappings: [] };
    mockOpenmrsFetch.mockResolvedValueOnce({ data: { setMembers: [setMember] } } as any);

    const result = await dataSource.fetchData('cholera', {
      concept: 'diagnosis-concept-set',
      conceptSourceUuid: 'icd-11-source',
      useSetMembersByConcept: true,
    });

    expect(mockOpenmrsFetch).toHaveBeenCalledWith(
      `${restBaseUrl}/concept/diagnosis-concept-set?v=${codedSetMemberRepresentation}&q=cholera`,
    );
    expect(result).toEqual([setMember]);
  });

  describe('searching by concept class', () => {
    const aspirin = { uuid: 'aspirin', display: 'Aspirin', conceptClass: { uuid: 'drug-class' } };
    const malaria = { uuid: 'malaria', display: 'Malaria', conceptClass: { uuid: 'diagnosis-class' } };
    const malaise = { uuid: 'malaise', display: 'Malaise', conceptClass: { uuid: 'symptom-class' } };

    // `q` must never be sent alongside `name`, `searchType` or `class`: the backend then skips the search
    // handler that understands `class`, and returns concepts of every class.
    const getRequestedParams = () =>
      mockOpenmrsFetch.mock.calls.map(([url]) => new URL(url as string, 'http://localhost').searchParams);

    it('sends the search term as `name` so that the backend applies a single class', async () => {
      mockOpenmrsFetch.mockResolvedValueOnce({ data: { results: [aspirin] } } as any);

      const results = await dataSource.fetchData('asp', { class: 'drug-class' });

      expect(mockOpenmrsFetch).toHaveBeenCalledTimes(1);
      expect(mockOpenmrsFetch).toHaveBeenCalledWith(
        `${restBaseUrl}/concept?name=asp&searchType=fuzzy&class=drug-class&v=${baseConceptRepresentation}`,
      );
      expect(getRequestedParams()[0].has('q')).toBe(false);
      expect(results).toEqual([aspirin]);
    });

    it('sends one request per class and merges the results without duplicates', async () => {
      mockOpenmrsFetch
        .mockResolvedValueOnce({ data: { results: [malaria] } } as any)
        .mockResolvedValueOnce({ data: { results: [malaise, malaise] } } as any);

      const results = await dataSource.fetchData('mal', { class: ['diagnosis-class', 'symptom-class'] });

      const requestedParams = getRequestedParams();
      expect(requestedParams.map((params) => params.get('class'))).toEqual(['diagnosis-class', 'symptom-class']);
      expect(requestedParams.map((params) => params.get('name'))).toEqual(['mal', 'mal']);
      expect(requestedParams.some((params) => params.has('q'))).toBe(false);
      expect(results).toEqual([malaria, malaise]);
    });

    it('drops concepts outside the configured classes when the backend does not recognise a class', async () => {
      mockOpenmrsFetch
        .mockResolvedValueOnce({ data: { results: [malaria] } } as any)
        .mockResolvedValueOnce({ data: { results: [malaria, aspirin] } } as any);

      const results = await dataSource.fetchData('a', { class: ['diagnosis-class', 'unknown-class'] });

      expect(results).toEqual([malaria]);
    });

    it('encodes the search term', async () => {
      mockOpenmrsFetch.mockResolvedValueOnce({ data: { results: [] } } as any);

      await dataSource.fetchData('vitamin b & c', { class: 'drug-class' });

      const [params] = getRequestedParams();
      expect(params.get('name')).toBe('vitamin b & c');
      expect(params.get('class')).toBe('drug-class');
    });

    it('lists the concepts of a class when there is no search term', async () => {
      mockOpenmrsFetch.mockResolvedValueOnce({ data: { results: [aspirin] } } as any);

      await dataSource.fetchData(null, { class: 'drug-class' });

      const [params] = getRequestedParams();
      expect(params.get('name')).toBe('');
      expect(params.get('class')).toBe('drug-class');
    });

    it('searches every class when none is configured', async () => {
      mockOpenmrsFetch.mockResolvedValueOnce({ data: { results: [aspirin, malaria] } } as any);

      const results = await dataSource.fetchData('a');

      expect(mockOpenmrsFetch).toHaveBeenCalledWith(
        `${restBaseUrl}/concept?name=a&searchType=fuzzy&v=${baseConceptRepresentation}`,
      );
      expect(results).toEqual([aspirin, malaria]);
    });
  });
});
