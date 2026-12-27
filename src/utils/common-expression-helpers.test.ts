import dayjs from 'dayjs';
import { vi, describe, it, expect, test, beforeEach, beforeAll, afterEach } from 'vitest';
import { CommonExpressionHelpers, simpleHash } from './common-expression-helpers';
import { type FormField, type FormSchema } from '../types';
import { loadZScoreReferences } from './zscore-service';

describe('CommonExpressionHelpers', () => {
  let helpers: CommonExpressionHelpers;
  const mockPatient = { birthDate: '1990-01-01', sex: 'male' };
  const mockFields: Array<FormField> = [
    {
      label: 'Question 1',
      type: 'obs',
      questionOptions: {
        rendering: 'radio',
        concept: 'question1_concept',
        answers: [],
      },
      id: 'question1',
    },
    {
      label: 'Question 2',
      type: 'obs',
      questionOptions: {
        rendering: 'radio',
        concept: 'question2_concept',
        answers: [],
      },
      id: 'question2',
    },
  ];
  const mockFieldValues = {};

  beforeEach(() => {
    helpers = new CommonExpressionHelpers(null, mockPatient, mockFields, mockFieldValues);
  });

  describe('isEmpty', () => {
    it('should return true if value is empty, null or undefined', () => {
      let val = '';

      expect(helpers.isEmpty(val)).toBe(true);

      val = 'test';
      expect(helpers.isEmpty(val)).toBe(false);

      val = null;
      expect(helpers.isEmpty(val)).toBe(true);

      val = undefined;
      expect(helpers.isEmpty(val)).toBe(true);
    });
  });

  describe('today', () => {
    it("should return today's date", () => {
      const today = helpers.today();
      expect(today).toBeInstanceOf(Date);
      expect(today.toDateString()).toBe(new Date().toDateString());
    });
  });

  describe('includes', () => {
    it('should return true if the collection includes the value', () => {
      const collection = [1, 2, 3];
      const value = 2;
      expect(helpers.includes(collection, value)).toBe(true);
    });

    it('should return false if the collection does not include the value', () => {
      const collection = [1, 2, 3];
      const value = 4;
      expect(helpers.includes(collection, value)).toBe(false);
    });
  });

  describe('isDateBefore', () => {
    it('should return true if the left date is before the right date', () => {
      const left = new Date('2021-01-01');
      const right = '2021-12-31';
      expect(helpers.isDateBefore(left, right)).toBe(true);
    });

    it('should return false if the left date is not before the right date', () => {
      const left = new Date('2021-12-31');
      const right = '2021-01-01';
      expect(helpers.isDateBefore(left, right)).toBe(false);
    });
  });

  describe('isDateAfter', () => {
    it('should return true if the selected date is after the calculated date', () => {
      const selectedDate = new Date('2022-01-01');
      const baseDate = new Date('2021-01-01');
      const duration = 1;
      const timePeriod = 'years';
      expect(helpers.isDateAfter(selectedDate, baseDate, duration, timePeriod)).toBe(true);
    });

    it('should return false if the selected date is not after the calculated date', () => {
      const selectedDate = new Date('2021-01-01');
      const baseDate = new Date('2022-01-01');
      const duration = 1;
      const timePeriod = 'years';
      expect(helpers.isDateAfter(selectedDate, baseDate, duration, timePeriod)).toBe(false);
    });
  });

  describe('isDateAfterSimple', () => {
    it('should return true if the left date is after the right date', () => {
      const left = new Date('2021-12-31');
      const right = '2021-01-01';
      expect(helpers.isDateAfterSimple(left, right)).toBe(true);
    });

    it('should return false if the left date is not after the right date', () => {
      const left = new Date('2021-01-01');
      const right = '2021-12-31';
      expect(helpers.isDateAfterSimple(left, right)).toBe(false);
    });

    it('should accept a Date object as the right parameter', () => {
      const left = new Date('2021-12-31');
      const right = new Date('2021-01-01');
      expect(helpers.isDateAfterSimple(left, right)).toBe(true);
    });

    it('should use custom format when provided', () => {
      const left = new Date('2021-12-31');
      const right = '31/01/2021';
      expect(helpers.isDateAfterSimple(left, right, 'DD/MM/YYYY')).toBe(true);
    });
  });

  describe('addWeeksToDate', () => {
    it('should add weeks to a date correctly', () => {
      const date = new Date('2021-01-01');
      const result = helpers.addWeeksToDate(date, 2);
      expect(result).toEqual(new Date('2021-01-15'));
    });

    it('should not mutate the original date', () => {
      const date = new Date('2021-01-01');
      const originalTime = date.getTime();
      helpers.addWeeksToDate(date, 2);
      expect(date.getTime()).toBe(originalTime);
    });
  });

  describe('addDaysToDate', () => {
    it('should add days to a date correctly', () => {
      const date = new Date('2021-01-01');
      const result = helpers.addDaysToDate(date, 10);
      expect(result).toEqual(new Date('2021-01-11'));
    });

    it('should not mutate the original date', () => {
      const date = new Date('2021-01-01');
      const originalTime = date.getTime();
      helpers.addDaysToDate(date, 10);
      expect(date.getTime()).toBe(originalTime);
    });

    it('should handle negative days', () => {
      const date = new Date('2021-01-15');
      const result = helpers.addDaysToDate(date, -5);
      expect(result).toEqual(new Date('2021-01-10'));
    });
  });

  describe('useFieldValue', () => {
    it('should return the field value if the key exists', () => {
      helpers.allFieldValues = { question1: 'value1' };
      expect(helpers.useFieldValue('question1')).toBe('value1');
    });

    it('should return null if the key does not exist', () => {
      expect(helpers.useFieldValue('question2')).toBe(null);
    });

    it("should register dependency of the current node to it's determinant", () => {
      // question1 as the current node
      helpers.node = {
        value: mockFields[0],
        type: 'field',
      };
      helpers.allFieldValues = { question1: 'value1', question2: 'value2' };

      helpers.useFieldValue('question2');
      // assert that question2 lists question1 as dependent
      expect(Array.from(mockFields[1].fieldDependents)).toStrictEqual(['question1']);
    });
  });

  describe('doesNotMatchExpression', () => {
    it('should return true if the value does not match the regex', () => {
      const regex = '^abc$';
      const value = 'def';
      expect(helpers.doesNotMatchExpression(regex, value)).toBe(true);
    });

    it('should return false if the value matches the regex', () => {
      const regex = '^abc$';
      const value = 'abc';
      expect(helpers.doesNotMatchExpression(regex, value)).toBe(false);
    });
  });

  describe('calcBMI', () => {
    it('should return the correct BMI value', () => {
      const height = 180;
      const weight = 75;
      expect(helpers.calcBMI(height, weight)).toBeCloseTo(23.1, 1);
    });

    it('should return null if height or weight is not provided', () => {
      expect(helpers.calcBMI(null, 75)).toBe(null);
      expect(helpers.calcBMI(180, null)).toBe(null);
    });
  });

  describe('calcBSA', () => {
    it('should return the correct BSA value using Mosteller formula', () => {
      // BSA = sqrt((height * weight) / 3600)
      // For height=180cm, weight=75kg: sqrt((180 * 75) / 3600) = sqrt(3.75) ≈ 1.94
      const height = 180;
      const weight = 75;
      expect(helpers.calcBSA(height, weight)).toBeCloseTo(1.94, 2);
    });

    it('should return null if height or weight is not provided', () => {
      expect(helpers.calcBSA(null, 75)).toBe(null);
      expect(helpers.calcBSA(180, null)).toBe(null);
      expect(helpers.calcBSA(0, 75)).toBe(null);
      expect(helpers.calcBSA(180, 0)).toBe(null);
    });
  });

  describe('calcEDD', () => {
    it('should return the expected date of delivery', () => {
      const lmp = new Date('2021-01-01');
      const expectedEDD = new Date('2021-10-08');
      expect(helpers.calcEDD(lmp)).toEqual(expectedEDD);
    });

    it('should return null if lmp is not provided', () => {
      expect(helpers.calcEDD(null)).toBe(null);
    });
  });

  describe('calcMonthsOnART', () => {
    it('should return the correct number of months on ART', () => {
      const artStartDate = new Date('2020-01-01');
      const today = new Date();
      const monthsOnART = dayjs(today).diff(dayjs(artStartDate), 'months');
      expect(helpers.calcMonthsOnART(artStartDate)).toBe(monthsOnART);
    });

    it('should return null if artStartDate is not provided', () => {
      expect(helpers.calcMonthsOnART(null)).toBe(null);
    });
  });

  describe('calcViralLoadStatus', () => {
    it('should return the correct viral load status', () => {
      expect(helpers.calcViralLoadStatus(100)).toBe('a6768be6-c08e-464d-8f53-5f4229508e54');
      expect(helpers.calcViralLoadStatus(50)).toBe('5d5e42cc-acc4-4069-b3a8-7163e0db5d96');
    });

    it('should return null if viralLoadCount is not provided', () => {
      expect(helpers.calcViralLoadStatus(null)).toBe(null);
    });
  });

  describe('calcNextVisitDate', () => {
    it('should return the correct next visit date', () => {
      const followupDate = new Date('2021-01-01');
      const arvDispensedInDays = 30;
      const expectedNextVisitDate = new Date('2021-01-31');
      expect(helpers.calcNextVisitDate(followupDate, arvDispensedInDays)).toEqual(expectedNextVisitDate);
    });

    it('should return null if followupDate or arvDispensedInDays is not provided', () => {
      expect(helpers.calcNextVisitDate(null, 30)).toBe(null);
      expect(helpers.calcNextVisitDate(new Date('2021-01-01'), null)).toBe(null);
    });
  });

  describe('calcTreatmentEndDate', () => {
    it('should return the correct treatment end date', () => {
      const followupDate = new Date('2021-01-01');
      const arvDispensedInDays = 30;
      const patientStatus = '160429AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
      const expectedTreatmentEndDate = new Date('2021-03-02');
      expect(helpers.calcTreatmentEndDate(followupDate, arvDispensedInDays, patientStatus)).toEqual(
        expectedTreatmentEndDate,
      );
    });

    it('should return null if followupDate, arvDispensedInDays, or patientStatus is not provided', () => {
      expect(helpers.calcTreatmentEndDate(null, 30, '160429AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA')).toBe(null);
      expect(helpers.calcTreatmentEndDate(new Date('2021-01-01'), null, '160429AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA')).toBe(
        null,
      );
      expect(helpers.calcTreatmentEndDate(new Date('2021-01-01'), 30, null)).toBe(null);
    });
  });

  describe('calcAgeBasedOnDate', () => {
    it('should return the correct age based on the date provided', () => {
      const dateValue = '2021-01-01';
      const expectedAge = 31;
      expect(helpers.calcAgeBasedOnDate(dateValue)).toBe(expectedAge);
    });

    it('should return the correct age based on the current date if no date is provided', () => {
      const currentYear = new Date().getFullYear();
      const birthYear = new Date(mockPatient.birthDate).getFullYear();
      const expectedAge = currentYear - birthYear;
      expect(helpers.calcAgeBasedOnDate()).toBe(expectedAge);
    });
  });

  describe('arrayContains', () => {
    it('should return true if the array contains all members', () => {
      const array = [1, 2, 3];
      const members = [1, 2];
      expect(helpers.arrayContains(array, members)).toBe(true);
    });

    it('should return false if the array does not contain all members', () => {
      const array = [1, 2, 3];
      const members = [1, 4];
      expect(helpers.arrayContains(array, members)).toBe(false);
    });
  });

  describe('arrayContainsAny', () => {
    it('should return true if the array contains any of the members', () => {
      const array = [1, 2, 3];
      const members = [1, 4];
      expect(helpers.arrayContainsAny(array, members)).toBe(true);
    });

    it('should return false if the array does not contain any of the members', () => {
      const array = [1, 2, 3];
      const members = [4, 5];
      expect(helpers.arrayContainsAny(array, members)).toBe(false);
    });
  });

  describe('parseDate', () => {
    it('returns a Date object', () => {
      const result = helpers.parseDate('2023-04-13');
      expect(result instanceof Date).toBe(true);
    });

    it('uses default format and offset values when passed as null arguments', () => {
      const result = helpers.parseDate('2023-04-13T01:23:45.678Z');
      expect(result.toISOString()).toEqual('2023-04-13T01:23:45.678Z');
    });
  });

  describe('formatDate', () => {
    it('should return a formatted date string', () => {
      const dateValue = '2022-11-21';
      const formattedDate = helpers.formatDate(dateValue, 'DD/MM/YYYY');
      expect(formattedDate).toBe('21/11/2022');
    });

    it('defaults to openmrs locale format if no format is passed', () => {
      const formattedDate = helpers.formatDate('2023-04-13T01:23:45.678Z');
      expect(formattedDate).toEqual('13-Apr-2023');
    });

    it('should throw an error if the value is not a valid date', () => {
      const invalidDateString = 'not a valid date';
      expect(() => {
        helpers.formatDate(invalidDateString);
      }).toThrow('DateFormatException: value passed is not a valid date');
    });
  });

  describe('extractRepeatingGroupValues', () => {
    it('should return the values of the specified key from the array of objects', () => {
      const array = [{ key1: 'value1' }, { key1: 'value2' }];
      const key = 'key1';
      expect(helpers.extractRepeatingGroupValues(key, array)).toEqual(['value1', 'value2']);
    });

    it('returns an empty array if the input array is empty', () => {
      const emptyArray = [];
      const values = helpers.extractRepeatingGroupValues('someKey', emptyArray);
      expect(values).toEqual([]);
    });
  });

  describe('calcGravida', () => {
    it('should return the correct gravida value', () => {
      const parityTerm = 2;
      const parityAbortion = 1;
      expect(helpers.calcGravida(parityTerm, parityAbortion)).toBe(3);
    });

    it('should throw an error if either input is not a valid number', () => {
      expect(() => {
        helpers.calcGravida('invalid', 1);
      }).toThrow('Both inputs must be valid numbers.');
    });
  });

  describe('calcTimeDifference', () => {
    it('should return the correct time difference in days', () => {
      const obsDate = dayjs().subtract(5, 'days');
      expect(helpers.calcTimeDifference(obsDate, 'd')).toBe(5);
    });

    it('should return the correct time difference in weeks', () => {
      const obsDate = dayjs().subtract(2, 'weeks');
      expect(helpers.calcTimeDifference(obsDate, 'w')).toBe(2);
    });

    it('should return the correct time difference in months', () => {
      const obsDate = dayjs().subtract(3, 'months');
      expect(helpers.calcTimeDifference(obsDate, 'm')).toBe(3);
    });

    it('should return the correct time difference in years', () => {
      const obsDate = dayjs().subtract(1, 'year');
      expect(helpers.calcTimeDifference(obsDate, 'y')).toBe(1);
    });

    it('should return 0 if obsDate is not provided', () => {
      expect(helpers.calcTimeDifference(null, 'd')).toBe(0);
    });
  });

  describe('resolve', () => {
    it('should resolve the promise', async () => {
      const promise = Promise.resolve('resolved value');
      const result = await helpers.resolve(promise);
      expect(result).toBe('resolved value');
    });
  });
});

describe('z-score helpers', () => {
  // The birth dates are relative to 30 September 2026, and the expected values are what the helpers
  // returned before their reference tables were loaded on demand, except weight-for-height from age 2 to 5,
  // which uses the WHO weight-for-height table (65 to 120 cm) rather than weight-for-length (45 to 110 cm)
  const birthDates = {
    infant30d: '2026-08-31',
    age2: '2024-06-15',
    age3: '2023-03-15',
    age4: '2022-01-10',
    age7: '2019-05-20',
    age12: '2014-02-02',
    age15: '2011-09-30',
    age16: '2009-11-01',
    adult: '1990-01-01',
    missingDOB: undefined as any,
    invalidDOB: 'not-a-date',
  };

  const formUsingAllHelpers: FormSchema = {
    name: 'Z-scores',
    processor: 'EncounterFormProcessor',
    uuid: 'zscore-form',
    referencedForms: [],
    encounterType: 'encounter-type',
    pages: [
      {
        label: 'Growth',
        sections: [
          {
            label: 'Z-scores',
            isExpanded: 'true',
            questions: ['calcWeightForHeightZscore', 'calcBMIForAgeZscore', 'calcHeightForAgeZscore'].map((helper) => ({
              id: helper,
              label: helper,
              type: 'obs',
              questionOptions: {
                rendering: 'text',
                concept: `${helper}-concept`,
                calculate: { calculateExpression: `${helper}(height, weight)` },
              },
            })),
          },
        ],
      },
    ],
  };

  beforeAll(async () => {
    await loadZScoreReferences(formUsingAllHelpers);
  });

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-09-30T12:00:00Z'));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it.each([
    ['calcWeightForHeightZscore', 'M', 'infant30d', [45, 2.5], '0'],
    ['calcWeightForHeightZscore', 'M', 'infant30d', [65.2, 7], '-1'],
    ['calcWeightForHeightZscore', 'M', 'infant30d', [80, 14], '3'],
    ['calcWeightForHeightZscore', 'M', 'infant30d', [95.7, 14], '-1'],
    ['calcWeightForHeightZscore', 'M', 'age2', [45, 2.5], null],
    ['calcWeightForHeightZscore', 'M', 'age2', [65.2, 7], '-1'],
    ['calcWeightForHeightZscore', 'M', 'age2', [80, 14], '3'],
    ['calcWeightForHeightZscore', 'M', 'age2', [95.7, 14], '-1'],
    ['calcWeightForHeightZscore', 'M', 'age4', [45, 2.5], null],
    ['calcWeightForHeightZscore', 'M', 'age4', [65.2, 7], '-1'],
    ['calcWeightForHeightZscore', 'M', 'age4', [80, 14], '3'],
    ['calcWeightForHeightZscore', 'M', 'age4', [95.7, 14], '-1'],
    ['calcWeightForHeightZscore', 'M', 'infant30d', [44.9, 2], null],
    ['calcWeightForHeightZscore', 'M', 'infant30d', [44.96, 2], null],
    ['calcWeightForHeightZscore', 'M', 'infant30d', [110.04, 20], null],
    ['calcWeightForHeightZscore', 'M', 'infant30d', [110.1, 20], null],
    ['calcWeightForHeightZscore', 'M', 'age3', [65, 7.5], '0'],
    ['calcWeightForHeightZscore', 'M', 'age3', [110.1, 20], '0'],
    ['calcWeightForHeightZscore', 'M', 'age3', [115, 21], '0'],
    ['calcWeightForHeightZscore', 'M', 'age3', [120, 25], '1'],
    ['calcWeightForHeightZscore', 'M', 'age3', [64.96, 7], null],
    ['calcWeightForHeightZscore', 'M', 'age3', [120.04, 22], null],
    ['calcWeightForHeightZscore', 'M', 'age2', [0, 10], null],
    ['calcWeightForHeightZscore', 'M', 'age7', [80, 10], null],
    ['calcWeightForHeightZscore', 'M', 'age7', [112, 20], null],
    ['calcWeightForHeightZscore', 'F', 'infant30d', [45, 2.5], '0'],
    ['calcWeightForHeightZscore', 'F', 'infant30d', [65.2, 7], '-1'],
    ['calcWeightForHeightZscore', 'F', 'infant30d', [80, 14], '3'],
    ['calcWeightForHeightZscore', 'F', 'infant30d', [95.7, 14], '0'],
    ['calcWeightForHeightZscore', 'F', 'age2', [45, 2.5], null],
    ['calcWeightForHeightZscore', 'F', 'age2', [65.2, 7], '-1'],
    ['calcWeightForHeightZscore', 'F', 'age2', [80, 14], '3'],
    ['calcWeightForHeightZscore', 'F', 'age2', [95.7, 14], '-1'],
    ['calcWeightForHeightZscore', 'F', 'age4', [45, 2.5], null],
    ['calcWeightForHeightZscore', 'F', 'age4', [65.2, 7], '-1'],
    ['calcWeightForHeightZscore', 'F', 'age4', [80, 14], '3'],
    ['calcWeightForHeightZscore', 'F', 'age4', [95.7, 14], '-1'],
    ['calcWeightForHeightZscore', 'F', 'infant30d', [44.9, 2], null],
    ['calcWeightForHeightZscore', 'F', 'infant30d', [110.1, 20], null],
    ['calcWeightForHeightZscore', 'F', 'age3', [65, 7.5], '0'],
    ['calcWeightForHeightZscore', 'F', 'age3', [110.1, 20], '0'],
    ['calcWeightForHeightZscore', 'F', 'age3', [115, 21], '0'],
    ['calcWeightForHeightZscore', 'F', 'age3', [120, 25], '0'],
    ['calcWeightForHeightZscore', 'F', 'age3', [64.96, 7], null],
    ['calcWeightForHeightZscore', 'F', 'age3', [120.04, 22], null],
    ['calcWeightForHeightZscore', 'F', 'age2', [0, 10], null],
    ['calcWeightForHeightZscore', 'F', 'age7', [80, 10], null],
    ['calcWeightForHeightZscore', 'F', 'age7', [112, 20], null],
    ['calcWeightForHeightZscore', 'U', 'age2', [65.2, 7], null],
    ['calcBMIForAgeZscore', 'M', 'age7', [120, 20], '-2'],
    ['calcBMIForAgeZscore', 'M', 'age7', [140, 35], '1'],
    ['calcBMIForAgeZscore', 'M', 'age7', [150, 60], '4'],
    ['calcBMIForAgeZscore', 'M', 'age12', [120, 20], '-3'],
    ['calcBMIForAgeZscore', 'M', 'age12', [140, 35], '-1'],
    ['calcBMIForAgeZscore', 'M', 'age12', [150, 60], '2'],
    ['calcBMIForAgeZscore', 'M', 'age16', [120, 20], '-4'],
    ['calcBMIForAgeZscore', 'M', 'age16', [140, 35], '-2'],
    ['calcBMIForAgeZscore', 'M', 'age16', [150, 60], '1'],
    ['calcBMIForAgeZscore', 'M', 'age12', [120, 0], null],
    ['calcBMIForAgeZscore', 'M', 'age2', [140, 35], null],
    ['calcBMIForAgeZscore', 'M', 'adult', [140, 35], null],
    ['calcBMIForAgeZscore', 'F', 'age7', [120, 20], '-2'],
    ['calcBMIForAgeZscore', 'F', 'age7', [140, 35], '1'],
    ['calcBMIForAgeZscore', 'F', 'age7', [150, 60], '3'],
    ['calcBMIForAgeZscore', 'F', 'age12', [120, 20], '-3'],
    ['calcBMIForAgeZscore', 'F', 'age12', [140, 35], '-1'],
    ['calcBMIForAgeZscore', 'F', 'age12', [150, 60], '2'],
    ['calcBMIForAgeZscore', 'F', 'age16', [120, 20], '-4'],
    ['calcBMIForAgeZscore', 'F', 'age16', [140, 35], '-2'],
    ['calcBMIForAgeZscore', 'F', 'age16', [150, 60], '1'],
    ['calcBMIForAgeZscore', 'F', 'age12', [120, 0], null],
    ['calcBMIForAgeZscore', 'F', 'age2', [140, 35], null],
    ['calcBMIForAgeZscore', 'F', 'adult', [140, 35], null],
    ['calcBMIForAgeZscore', 'U', 'age7', [140, 35], null],
    ['calcHeightForAgeZscore', 'M', 'infant30d', [60], '2'],
    ['calcHeightForAgeZscore', 'M', 'infant30d', [95], '4'],
    ['calcHeightForAgeZscore', 'M', 'infant30d', [150], '4'],
    ['calcHeightForAgeZscore', 'M', 'age2', [60], '-4'],
    ['calcHeightForAgeZscore', 'M', 'age2', [95], '1'],
    ['calcHeightForAgeZscore', 'M', 'age2', [150], '4'],
    ['calcHeightForAgeZscore', 'M', 'age7', [60], '-4'],
    ['calcHeightForAgeZscore', 'M', 'age7', [95], '-4'],
    ['calcHeightForAgeZscore', 'M', 'age7', [150], '4'],
    ['calcHeightForAgeZscore', 'M', 'age12', [60], '-4'],
    ['calcHeightForAgeZscore', 'M', 'age12', [95], '-4'],
    ['calcHeightForAgeZscore', 'M', 'age12', [150], '-1'],
    ['calcHeightForAgeZscore', 'M', 'age12', [0], null],
    ['calcHeightForAgeZscore', 'M', 'adult', [150], null],
    ['calcHeightForAgeZscore', 'F', 'infant30d', [60], '3'],
    ['calcHeightForAgeZscore', 'F', 'infant30d', [95], '4'],
    ['calcHeightForAgeZscore', 'F', 'infant30d', [150], '4'],
    ['calcHeightForAgeZscore', 'F', 'age2', [60], '-4'],
    ['calcHeightForAgeZscore', 'F', 'age2', [95], '1'],
    ['calcHeightForAgeZscore', 'F', 'age2', [150], '4'],
    ['calcHeightForAgeZscore', 'F', 'age7', [60], '-4'],
    ['calcHeightForAgeZscore', 'F', 'age7', [95], '-4'],
    ['calcHeightForAgeZscore', 'F', 'age7', [150], '4'],
    ['calcHeightForAgeZscore', 'F', 'age12', [60], '-4'],
    ['calcHeightForAgeZscore', 'F', 'age12', [95], '-4'],
    ['calcHeightForAgeZscore', 'F', 'age12', [150], '-1'],
    ['calcHeightForAgeZscore', 'F', 'age15', [160], '-1'],
    ['calcHeightForAgeZscore', 'M', 'age15', [160], '-2'],
    ['calcHeightForAgeZscore', 'F', 'age12', [0], null],
    ['calcHeightForAgeZscore', 'F', 'adult', [150], null],
    ['calcHeightForAgeZscore', 'U', 'age2', [95], null],
    ['calcWeightForHeightZscore', 'F', 'missingDOB', [80, 10], null],
    ['calcWeightForHeightZscore', 'M', 'missingDOB', [80, 10], null],
    ['calcWeightForHeightZscore', 'F', 'invalidDOB', [80, 10], null],
    ['calcWeightForHeightZscore', 'M', 'invalidDOB', [80, 10], null],
    ['calcHeightForAgeZscore', 'F', 'missingDOB', [150], null],
    ['calcHeightForAgeZscore', 'M', 'missingDOB', [150], null],
    ['calcHeightForAgeZscore', 'F', 'invalidDOB', [150], null],
    ['calcHeightForAgeZscore', 'M', 'invalidDOB', [150], null],
    ['calcBMIForAgeZscore', 'F', 'missingDOB', [140, 35], null],
    ['calcBMIForAgeZscore', 'M', 'missingDOB', [140, 35], null],
    ['calcBMIForAgeZscore', 'F', 'invalidDOB', [140, 35], null],
    ['calcBMIForAgeZscore', 'M', 'invalidDOB', [140, 35], null],
  ] as Array<[string, string, keyof typeof birthDates, Array<number>, string | null]>)(
    '%s for a %s patient (%s) with %j returns %j',
    (helper, sex, age, args, expected) => {
      const helpers = new CommonExpressionHelpers(null, { sex, birthDate: birthDates[age] }, [], {});

      expect(helpers[helper](...args)).toBe(expected);
    },
  );

  it.each([
    ['M', 'age2', ['65.2', 7], '-1'],
    ['M', 'age2', ['80', 14], '3'],
    ['F', 'age2', ['95.7', 14], '-1'],
    ['M', 'age2', ['44.9', 2], null],
    ['M', 'age2', ['120.1', 20], null],
    ['M', 'age2', ['0', 10], null],
    ['M', 'age2', ['', 10], null],
    ['M', 'age2', ['abc', 10], null],
  ] as Array<[string, keyof typeof birthDates, [string, number], string | null]>)(
    'calcWeightForHeightZscore for a %s patient (%s) accepts a string height %j and returns %j',
    (sex, age, args, expected) => {
      const helpers = new CommonExpressionHelpers(null, { sex, birthDate: birthDates[age] }, [], {});

      expect(helpers.calcWeightForHeightZscore(...args)).toBe(expected);
    },
  );

  it('uses the age on the encounter date', () => {
    const girl = { sex: 'F', birthDate: '2020-03-01' };
    const scoresOn = (encounterDate?: Date) => {
      const helpers = new CommonExpressionHelpers(null, girl, [], {}, encounterDate);
      return [
        helpers.calcHeightForAgeZscore(74.5),
        helpers.calcWeightForHeightZscore(74.5, 7.6),
        helpers.calcBMIForAgeZscore(110, 18.5),
      ];
    };

    expect(scoresOn(new Date('2021-03-01T10:00:00Z'))).toEqual(['0', '-3', null]);
    expect(scoresOn(new Date('2026-03-01T10:00:00Z'))).toEqual(['-4', null, '0']);
    // without an encounter date, the scores are for today
    expect(scoresOn()).toEqual(scoresOn(new Date()));
  });

  it('prefers the encounter date entered in the form, and recalculates when it changes', () => {
    const score = { id: 'score', type: 'obs' } as FormField;
    const visitDate = { id: 'visitDate', type: 'encounterDatetime' } as FormField;
    const scoreWith = (visitDateValue: Date | null) =>
      new CommonExpressionHelpers(
        { value: score, type: 'field' },
        { sex: 'F', birthDate: '2025-03-01' },
        [visitDate, score],
        { visitDate: visitDateValue },
        new Date('2026-09-01T10:00:00Z'),
      ).calcHeightForAgeZscore(74.5);

    expect(scoreWith(new Date('2026-03-01T10:00:00Z'))).toBe('0');
    expect(scoreWith(null)).toBe('-3');
    expect(visitDate.fieldDependents).toEqual(new Set(['score']));
  });

  // `yarn test` runs in UTC. A date picker without a time gives midnight in the local time zone.
  it.each(['Africa/Nairobi', 'America/Port-au-Prince'])(
    'counts whole days from the birth date to an encounter date without a time in %s',
    (timezone) => {
      const originalTimezone = process.env.TZ;
      process.env.TZ = timezone;
      try {
        const scoreOn = (encounterDate: Date) =>
          new CommonExpressionHelpers(
            null,
            { sex: 'F', birthDate: '2024-03-01' },
            [],
            {},
            encounterDate,
          ).calcWeightForHeightZscore(110, 16.8);

        // The weight-for-length table is for children under 2, and the weight-for-height table is from 2
        expect(scoreOn(new Date(2026, 1, 28))).toBe('-1');
        expect(scoreOn(new Date(2026, 1, 28, 23))).toBe('-1');
        expect(scoreOn(new Date(2026, 2, 1))).toBe('-2');
      } finally {
        process.env.TZ = originalTimezone;
      }
    },
  );
});

describe('simpleHash', () => {
  test('should return the same hash for the same input string', () => {
    const expression = "linkedToCare == '488b58ff-64f5-4f8a-8979-fa79940b1594'";
    const hash1 = simpleHash(expression);
    const hash2 = simpleHash(expression);
    expect(hash1).toBe(hash2);
  });

  test('should return different hashes for different input strings', () => {
    const expression1 = "linkedToCare == '488b58ff-64f5-4f8a-8979-fa79940b1594'";
    const expression2 = "linkedToCare !== '488b58ff-64f5-4f8a-8979-fa79940b1594'";
    const hash1 = simpleHash(expression1);
    const hash2 = simpleHash(expression2);
    expect(hash1).not.toBe(hash2);
  });

  test('should handle empty string and return 0', () => {
    const expression = '';
    const hash = simpleHash(expression);
    expect(hash).toBe(0);
  });

  test('should handle long strings without errors', () => {
    const longExpression = 'left != right &'.repeat(1000);
    const hash = simpleHash(longExpression);
    expect(hash).toBeDefined();
  });

  test('should return consistent hash for strings with Unicode characters', () => {
    const str = '😊💻';
    const hash1 = simpleHash(str);
    const hash2 = simpleHash(str);
    expect(hash1).toBe(hash2);
  });
});
