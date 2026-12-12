import { openmrsFetch, restBaseUrl, type OpenmrsResource } from '@openmrs/esm-framework';
import { BaseOpenMRSDataSource } from './data-source';
import { isEmpty } from '../validators/form-validator';

const baseConceptRepresentation = 'custom:(uuid,display,conceptClass:(uuid,display))';
const codedConceptRepresentation =
  'custom:(uuid,display,conceptClass:(uuid,display),mappings:(conceptMapType:(uuid,display),conceptReferenceTerm:(code,conceptSource:(uuid))))';
const sameAsConceptMapTypeUuid = '35543629-7d8c-11e1-909d-c80aa9edcf4e';

interface ConceptMapping {
  conceptMapType?: {
    uuid?: string;
    display?: string;
  };
  conceptReferenceTerm?: {
    code?: string;
    conceptSource?: {
      uuid?: string;
    };
  };
}

interface ConceptResource extends OpenmrsResource {
  conceptClass?: {
    uuid?: string;
    display?: string;
  };
  mappings?: Array<ConceptMapping>;
}

export class ConceptDataSource extends BaseOpenMRSDataSource {
  constructor() {
    super(`${restBaseUrl}/concept?v=${baseConceptRepresentation}`);
  }

  fetchData(searchTerm: string, config?: Record<string, any>): Promise<any[]> {
    if (isEmpty(config?.class) && isEmpty(config?.concept) && !config?.useSetMembersByConcept && isEmpty(searchTerm)) {
      return Promise.resolve([]);
    }

    const representation = config?.conceptSourceUuid ? codedConceptRepresentation : baseConceptRepresentation;

    if (Array.isArray(config?.class)) {
      return this.searchConceptsInClasses(searchTerm, config.class, representation);
    }

    if (config?.concept && config?.useSetMembersByConcept) {
      const setMemberRepresentation = config?.conceptSourceUuid
        ? 'custom:(uuid,setMembers:(uuid,display,mappings:(conceptMapType:(uuid,display),conceptReferenceTerm:(code,conceptSource:(uuid)))))'
        : 'custom:(uuid,setMembers:(uuid,display))';
      const conceptSetUrl = `${restBaseUrl}/concept/${config.concept}?v=${setMemberRepresentation}`;
      return openmrsFetch(searchTerm ? `${conceptSetUrl}&q=${searchTerm}` : conceptSetUrl).then(({ data }) => {
        // return the setMembers from the retrieved concept object
        return data['setMembers'];
      });
    }

    return this.searchConcepts(searchTerm, representation, config?.class);
  }

  fetchSingleItem(uuid: string, config?: Record<string, any>): Promise<ConceptResource | null> {
    const representation = config?.conceptSourceUuid ? codedConceptRepresentation : baseConceptRepresentation;
    return openmrsFetch(`${restBaseUrl}/concept/${uuid}?v=${representation}`).then(({ data }) => data);
  }

  toUuidAndDisplay(data: ConceptResource, config?: Record<string, any>): OpenmrsResource {
    const item = super.toUuidAndDisplay(data);
    const code = this.getConceptSourceMapping(data, config?.conceptSourceUuid)?.conceptReferenceTerm?.code;
    return code ? { ...item, code } : item;
  }

  /**
   * The search term is sent as `name`, not `q`. The backend's concept search handler doesn't support `q`, and
   * sending it makes the backend fall back to a search that ignores `class`.
   */
  private searchConcepts(
    searchTerm: string,
    representation: string,
    conceptClass?: string,
  ): Promise<Array<ConceptResource>> {
    const name = encodeURIComponent(searchTerm ?? '');
    const classParam = conceptClass ? `&class=${conceptClass}` : '';
    return openmrsFetch(`${restBaseUrl}/concept?name=${name}&searchType=fuzzy${classParam}&v=${representation}`).then(
      ({ data }) => data.results,
    );
  }

  /**
   * The backend accepts a single class per search, so this makes one request per class.
   */
  private async searchConceptsInClasses(
    searchTerm: string,
    conceptClasses: Array<string>,
    representation: string,
  ): Promise<Array<ConceptResource>> {
    const results = await Promise.all(
      conceptClasses.map((conceptClass) => this.searchConcepts(searchTerm, representation, conceptClass)),
    );

    // The backend ignores a class it doesn't recognise and returns concepts of every class
    const concepts = results.flat().filter((concept) => conceptClasses.includes(concept.conceptClass?.uuid));
    return Array.from(new Map(concepts.map((concept) => [concept.uuid, concept])).values());
  }

  private getConceptSourceMapping(concept: ConceptResource, conceptSourceUuid?: string): ConceptMapping | undefined {
    if (!conceptSourceUuid) {
      return undefined;
    }

    const mappingsToSource =
      concept.mappings?.filter((mapping) => mapping.conceptReferenceTerm?.conceptSource?.uuid === conceptSourceUuid) ??
      [];
    return (
      mappingsToSource.find(
        (mapping) =>
          mapping.conceptMapType?.uuid === sameAsConceptMapTypeUuid ||
          mapping.conceptMapType?.display?.toUpperCase() === 'SAME-AS',
      ) ?? mappingsToSource[0]
    );
  }
}
