import { type FormField } from '../types';
import { vi, describe, it, expect, test } from 'vitest';
import { FieldValidator } from './form-validator';


describe('FieldValidator - validate', () => {
  const numberInputField: FormField = {
    label: 'A Question of type obs that renders a Number input',
    type: 'obs',
    questionOptions: {
      rendering: 'number',
      concept: 'a-system-defined-concept-uuid',
      min: '5',
      max: '10',
    },
    meta: {},
    id: 'sampleNumberQuestion',
  };

  const numberWithDecimalsInputField: FormField = {
    label: 'A Question of type obs that renders a Number input',
    type: 'obs',
    questionOptions: {
      rendering: 'number',
      concept: 'a-system-defined-concept-uuid',
      disallowDecimals: true,
      min: '5.0',
      max: '10.0',
    },
    id: 'sampleNumberWithDecimalsQuestion',
  };

  const textInputField: FormField = {
    label: 'A Question of type obs that renders a Text input',
    type: 'obs',
    questionOptions: {
      rendering: 'text',
      concept: 'a-system-defined-concept-uuid',
      minLength: '5',
      maxLength: '10',
    },
    meta: {},
    id: 'sampleTextQuestion',
  };

  const textInputFieldWithoutValidation: FormField = {
    label: 'A Question of type obs that renders a Text input',
    type: 'obs',
    questionOptions: {
      rendering: 'text',
      concept: 'a-system-defined-concept-uuid',
    },
    meta: {},
    id: 'sampleTextQuestion',
  };

  const textInputFieldWithMinValidation: FormField = {
    label: 'A Question of type obs that renders a Text input',
    type: 'obs',
    questionOptions: {
      rendering: 'text',
      concept: 'a-system-defined-concept-uuid',
      minLength: '5',
    },
    meta: {},
    id: 'sampleTextQuestion',
  };

  const textInputFieldWithMaxValidation: FormField = {
    label: 'A Question of type obs that renders a Text input',
    type: 'obs',
    questionOptions: {
      rendering: 'text',
      concept: 'a-system-defined-concept-uuid',
      maxLength: '10',
    },
    meta: {},
    id: 'sampleTextQuestion',
  };

  it('should fail on wrong max length only for inputText', () => {
    const validationErrors = FieldValidator.validate(textInputFieldWithMaxValidation, 'super long text to test', null);

    expect(validationErrors).toEqual([
      {
        errCode: 'field.outOfBound',
        message: `Length should not exceed ${textInputField.questionOptions.maxLength} characters`,
        resultType: 'error',
      },
    ]);
  });

  it('should fail on wrong min length only for inputText', () => {
    const validationErrors = FieldValidator.validate(textInputFieldWithMinValidation, 'sup', null);

    expect(validationErrors).toEqual([
      {
        errCode: 'field.outOfBound',
        message: `Length should be at least ${textInputField.questionOptions.minLength} characters`,
        resultType: 'error',
      },
    ]);
  });

  it('should not fail if min and max is not defined for inputText', () => {
    const validationErrors = FieldValidator.validate(
      textInputFieldWithoutValidation,
      'super text super text super text',
      null
    );

    expect(validationErrors).toEqual([]);
  });

  it('should fail for text length greater than the max defined length', () => {
    const validationErrors = FieldValidator.validate(textInputField, 'super text super text super text', null);

    expect(validationErrors).toEqual([
      {
        errCode: 'field.outOfBound',
        message: `Length should not exceed ${textInputField.questionOptions.maxLength} characters`,
        resultType: 'error',
      },
    ]);
  });

  it('should fail for text length lesser than the min defined length', () => {
    const validationErrors = FieldValidator.validate(textInputField, 'text', null);

    expect(validationErrors).toEqual([
      {
        errCode: 'field.outOfBound',
        message: `Length should be at least ${textInputField.questionOptions.minLength} characters`,
        resultType: 'error',
      },
    ]);
  });

  it('should accept value with length within the defined range', () => {
    const validationErrors = FieldValidator.validate(textInputField, 'qwertyu', null);
    expect(validationErrors).toEqual([]);
  });

  it('should accept value with length equal to minLength', () => {
    const validationErrors = FieldValidator.validate(textInputField, 'qwert', null);
    expect(validationErrors).toEqual([]);
  });

  it('should accept value with length equal to maxLength', () => {
    const validationErrors = FieldValidator.validate(textInputField, 'qwertyuiop', null);
    expect(validationErrors).toEqual([]);
  });

  // Number Input Validator Tests
  it('should fail for number lesser than the defined min allowed', () => {
    const validationErrors = FieldValidator.validate(numberInputField, 3, null);

    expect(validationErrors).toEqual([
      {
        errCode: 'field.outOfBound',
        message: `Value must be greater than ${numberInputField.questionOptions.min}`,
        resultType: 'error',
      },
    ]);
  });

  it('should fail for numbers greater than the defined max allowed', () => {
    const validationErrors = FieldValidator.validate(numberInputField, 100, null);

    expect(validationErrors).toEqual([
      {
        errCode: 'field.outOfBound',
        message: `Value must be lower than ${numberInputField.questionOptions.max}`,
        resultType: 'error',
      },
    ]);
  });

  it('should fail for numbers with decimals', () => {
    const validationErrors = FieldValidator.validate(numberWithDecimalsInputField, 8.5, null);
    expect(validationErrors).toEqual([
      {
        errCode: 'field.outOfBound',
        message: 'Decimal values are not allowed for this field',
        resultType: 'error',
      },
    ]);
  });
});

describe("FieldValidator - the concept's absolute limits", () => {
  const temperatureField = (
    concept: { hiAbsolute?: number | null; lowAbsolute?: number | null },
    limits: { min?: string; max?: string } = {},
  ): FormField => ({
    label: 'Temperature (C)',
    type: 'obs',
    questionOptions: { rendering: 'number', concept: 'temperature-concept-uuid', ...limits },
    meta: { concept: { uuid: 'temperature-concept-uuid', display: 'Temperature (C)', ...concept } },
    id: 'temperature',
  });
  const messageFor = (field: FormField, value: number) => FieldValidator.validate(field, value)[0]?.message;

  it('should fail for a number above hiAbsolute when the form sets no max', () => {
    expect(FieldValidator.validate(temperatureField({ hiAbsolute: 47, lowAbsolute: 25 }), 47.5)).toEqual([
      { errCode: 'field.outOfBound', message: 'Value must be lower than 47', resultType: 'error' },
    ]);
  });

  it('should fail for a number below lowAbsolute when the form sets no min', () => {
    expect(FieldValidator.validate(temperatureField({ hiAbsolute: 47, lowAbsolute: 25 }), 24.9)).toEqual([
      { errCode: 'field.outOfBound', message: 'Value must be greater than 25', resultType: 'error' },
    ]);
  });

  it('should accept the limits themselves, as the server does', () => {
    expect(FieldValidator.validate(temperatureField({ hiAbsolute: 47, lowAbsolute: 25 }), 47)).toEqual([]);
    expect(FieldValidator.validate(temperatureField({ hiAbsolute: 47, lowAbsolute: 25 }), 25)).toEqual([]);
  });

  it("should apply the form's limits when they are stricter than the concept's", () => {
    const field = temperatureField({ hiAbsolute: 47, lowAbsolute: 25 }, { min: '30', max: '43' });
    expect(messageFor(field, 44)).toBe('Value must be lower than 43');
    expect(messageFor(field, 29)).toBe('Value must be greater than 30');
  });

  it("should apply the concept's limits when they are stricter than the form's", () => {
    const field = temperatureField({ hiAbsolute: 47, lowAbsolute: 25 }, { min: '0', max: '100' });
    expect(messageFor(field, 50)).toBe('Value must be lower than 47');
    expect(messageFor(field, 10)).toBe('Value must be greater than 25');
  });

  it('should apply a single absolute limit when the concept has only one', () => {
    const field = temperatureField({ hiAbsolute: 47, lowAbsolute: null });
    expect(messageFor(field, 48)).toBe('Value must be lower than 47');
    expect(FieldValidator.validate(field, -1000)).toEqual([]);
  });

  it('should add no limit for a concept without absolute limits', () => {
    expect(FieldValidator.validate(temperatureField({ hiAbsolute: null, lowAbsolute: null }), 1000)).toEqual([]);
    expect(FieldValidator.validate(temperatureField({}), -5)).toEqual([]);
  });
});
