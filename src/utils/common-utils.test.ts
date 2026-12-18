import {
  clearSubmission,
  flattenObsList,
  getDateWithinVisitWindow,
  getEncounterDateWithinVisit,
  gracefullySetSubmission,
  hasRendering,
  hasSubmission,
  isViewMode,
  parseToLocalDateTime,
  pxToRem,
  updateFormSectionReferences,
} from './common-utils';
import { vi, describe, it, expect, type Mock } from 'vitest';
import { type Visit } from '@openmrs/esm-framework';
import { isEmpty } from '../validators/form-validator';
import { obsList } from '__mocks__/forms';
import { type FormField } from '../types';

vi.mock('../validators/form-validator', () => ({
  isEmpty: vi.fn(),
}));

describe('utils functions', () => {
  describe('flattenObsList', () => {
    it('should flatten a nested obs list', () => {
      const result = flattenObsList(obsList);
      expect(result).toHaveLength(2);
    });
  });

  describe('hasRendering', () => {
    it('should return true if the field has the specified rendering', () => {
      const field: FormField = {
        label: 'Test Field',
        type: 'obs',
        questionOptions: { rendering: 'text' },
        id: 'testFieldId',
      } as FormField;

      expect(hasRendering(field, 'text')).toBe(true);
    });

    it('should return false if the field does not have the specified rendering', () => {
      const field: FormField = {
        label: 'Test Field',
        type: 'obs',
        questionOptions: { rendering: 'textarea' },
        id: 'testFieldId',
      } as FormField;

      expect(hasRendering(field, 'text')).toBe(false);
    });
  });

  describe('clearSubmission', () => {
    it('should initialize the submission object if not present and clear values', () => {
      const field: FormField = {
        label: 'Test Field',
        type: 'obs',
        questionOptions: {},
        id: 'testFieldId',
        meta: {},
      } as FormField;

      clearSubmission(field);

      expect(field.meta.submission).toEqual({
        voidedValue: null,
        newValue: null,
      });
    });
  });

  describe('gracefullySetSubmission', () => {
    it('should set the newValue and voidedValue correctly', () => {
      const field: FormField = {
        label: 'Test Field',
        type: 'obs',
        questionOptions: {},
        id: 'testFieldId',
        meta: {},
      } as FormField;

      (isEmpty as Mock).mockReturnValueOnce(false).mockReturnValueOnce(false);

      const newValue = 'new value';
      const voidedValue = 'voided value';

      gracefullySetSubmission(field, newValue, voidedValue);

      expect(field.meta.submission).toEqual({
        voidedValue: 'voided value',
        newValue: 'new value',
      });
    });

    it('should not set values if they are empty', () => {
      const field: FormField = {
        label: 'Test Field',
        type: 'obs',
        questionOptions: {},
        id: 'testFieldId',
        meta: {},
      } as FormField;

      (isEmpty as Mock).mockReturnValueOnce(true).mockReturnValueOnce(true);

      gracefullySetSubmission(field, '', '');

      expect(field.meta.submission).toEqual({});
    });
  });

  describe('hasSubmission', () => {
    it('should return true if there is a newValue or voidedValue', () => {
      const field: FormField = {
        label: 'Test Field',
        type: 'obs',
        questionOptions: {},
        id: 'testFieldId',
        meta: {
          submission: {
            newValue: 'new value',
            voidedValue: 'voided value',
          },
        },
      } as FormField;

      expect(hasSubmission(field)).toBe(true);
    });

    it('should return false if there is no newValue or voidedValue', () => {
      const field: FormField = {
        label: 'Test Field',
        type: 'obs',
        questionOptions: {},
        id: 'testFieldId',
        meta: {},
      } as FormField;

      expect(hasSubmission(field)).toBe(false);
    });
  });
});

describe('getDateWithinVisitWindow', () => {
  const date = new Date('2026-06-11T12:00:00.000Z');

  it('should return the date unchanged when there is no visit', () => {
    expect(getDateWithinVisitWindow(date, undefined)).toEqual(date);
  });

  it('should return the date unchanged when it falls within the visit window', () => {
    const visit = {
      startDatetime: '2026-06-11T09:00:00.000Z',
      stopDatetime: '2026-06-11T17:00:00.000Z',
    } as Visit;

    expect(getDateWithinVisitWindow(date, visit)).toEqual(date);
  });

  it('should return the date unchanged for an active visit with no stop datetime', () => {
    const visit = {
      startDatetime: '2026-06-11T09:00:00.000Z',
      stopDatetime: null,
    } as Visit;

    expect(getDateWithinVisitWindow(date, visit)).toEqual(date);
  });

  it('should return the visit start datetime when the date is after the visit window (retrospective entry)', () => {
    const visit = {
      startDatetime: '2026-06-10T09:00:00.000Z',
      stopDatetime: '2026-06-10T17:00:00.000Z',
    } as Visit;

    expect(getDateWithinVisitWindow(date, visit)).toEqual(new Date('2026-06-10T09:00:00.000Z'));
  });

  it('should return the visit start datetime when the date is before the visit window', () => {
    const visit = {
      startDatetime: '2026-06-12T09:00:00.000Z',
      stopDatetime: null,
    } as Visit;

    expect(getDateWithinVisitWindow(date, visit)).toEqual(new Date('2026-06-12T09:00:00.000Z'));
  });
});

describe('getEncounterDateWithinVisit', () => {
  const visit = {
    startDatetime: '2026-06-10T09:00:00.000Z',
    stopDatetime: '2026-06-11T17:00:00.000Z',
  } as Visit;

  it('should return the date unchanged when there is no visit', () => {
    const date = new Date('2026-06-10T00:00:00.000Z');

    expect(getEncounterDateWithinVisit(date, undefined)).toEqual(date);
  });

  it('should return the date unchanged when it falls within the visit window', () => {
    const date = new Date('2026-06-10T12:00:00.000Z');

    expect(getEncounterDateWithinVisit(date, visit)).toEqual(date);
  });

  it('should return the visit start for a date before it on the day the visit started', () => {
    const midnight = new Date('2026-06-10T00:00:00.000Z');

    expect(getEncounterDateWithinVisit(midnight, visit)).toEqual(new Date('2026-06-10T09:00:00.000Z'));
  });

  it('should return the visit stop for a date after it on the day the visit stopped', () => {
    const evening = new Date('2026-06-11T20:00:00.000Z');

    expect(getEncounterDateWithinVisit(evening, visit)).toEqual(new Date('2026-06-11T17:00:00.000Z'));
  });

  it('should return the date unchanged when it is on a day before the visit started', () => {
    const dayBefore = new Date('2026-06-09T12:00:00.000Z');

    expect(getEncounterDateWithinVisit(dayBefore, visit)).toEqual(dayBefore);
  });

  it('should return the date unchanged when it is on a day after the visit stopped', () => {
    const dayAfter = new Date('2026-06-12T08:00:00.000Z');

    expect(getEncounterDateWithinVisit(dayAfter, visit)).toEqual(dayAfter);
  });

  it('should not move a date after the start of a visit that has not stopped', () => {
    const date = new Date('2026-06-20T12:00:00.000Z');

    expect(getEncounterDateWithinVisit(date, { startDatetime: '2026-06-10T09:00:00.000Z' } as Visit)).toEqual(date);
  });

  it('should return the bound of a visit that starts and stops at the same second for a time in that minute', () => {
    const instantVisit = {
      startDatetime: '2026-06-10T09:30:42.000Z',
      stopDatetime: '2026-06-10T09:30:42.000Z',
    } as Visit;

    expect(getEncounterDateWithinVisit(new Date('2026-06-10T09:30:00.000Z'), instantVisit)).toEqual(
      new Date('2026-06-10T09:30:42.000Z'),
    );
    expect(getEncounterDateWithinVisit(new Date('2026-06-10T09:31:00.000Z'), instantVisit)).toEqual(
      new Date('2026-06-10T09:30:42.000Z'),
    );
  });
});

describe('isViewMode', () => {
  it('returns true for view and embedded-view', () => {
    expect(isViewMode('view')).toBe(true);
    expect(isViewMode('embedded-view')).toBe(true);
  });

  it('returns false for enter and edit', () => {
    expect(isViewMode('enter')).toBe(false);
    expect(isViewMode('edit')).toBe(false);
  });
});

describe('updateFormSectionReferences', () => {
  it('returns a new top-level object with new sections arrays but the same page objects', () => {
    const section = { label: 'Section', isExpanded: 'true', questions: [] };
    const page = { label: 'Page', sections: [section] };
    const originalSections = page.sections;
    const formJson = { name: 'Form', pages: [page] } as any;

    const result = updateFormSectionReferences(formJson);

    expect(result).not.toBe(formJson);
    expect(result.pages[0]).toBe(page);
    expect(result.pages[0].sections).not.toBe(originalSections);
    expect(result.pages[0].sections[0]).toBe(section);
  });

  it('reassigns the pages array on the input object (mutating it)', () => {
    const originalPages = [{ label: 'Page', sections: [] }];
    const formJson = { name: 'Form', pages: originalPages } as any;

    updateFormSectionReferences(formJson);

    expect(formJson.pages).not.toBe(originalPages);
  });
});

describe('pxToRem', () => {
  it('divides by the default 16px font size', () => {
    expect(pxToRem(32)).toBe(2);
    expect(pxToRem(8)).toBe(0.5);
  });

  it('honors a custom font size', () => {
    expect(pxToRem(32, 8)).toBe(4);
  });
});

describe('parseToLocalDateTime', () => {
  it('should parse valid date string with time correctly', () => {
    const dateString = '2023-06-27T14:30:00';
    const expectedDate = new Date(2023, 5, 27, 14, 30, 0);
    const parsedDate = parseToLocalDateTime(dateString);

    expect(parsedDate).toEqual(expectedDate);
  });

  it('should parse valid date string without time correctly', () => {
    const dateString = '2023-06-27';
    const expectedDate = new Date(2023, 5, 27);
    const parsedDate = parseToLocalDateTime(dateString);

    // Set hours, minutes, and seconds to 0 since the input doesn't contain time
    expectedDate.setHours(0, 0, 0, 0);

    expect(parsedDate).toEqual(expectedDate);
  });

  it('should read the instant from a date string with a UTC offset', () => {
    const parsedDate = parseToLocalDateTime('2026-10-07T23:30:00.000+0530');

    expect(parsedDate.toISOString()).toBe('2026-10-07T18:00:00.000Z');
  });

  it('should handle invalid date string format gracefully', () => {
    const dateString = 'invalid-date-string';
    const parsedDate = parseToLocalDateTime(dateString);

    // Check if the parsedDate is an Invalid Date
    expect(isNaN(parsedDate.getTime())).toBe(true);
  });
});
