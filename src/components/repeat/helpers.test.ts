import { cloneRepeatField, updateFieldIdInExpression } from './helpers';
import { type FormField } from '../../types';
import { vi, describe, it, expect } from 'vitest';

describe('RepeatingFieldComponent - handleExpressionFieldIdUpdate', () => {
  it('Should handle update of expression with ids in repeat group', () => {
    const expression =
      "infantStatus !== '151849AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' && infantStatus !== '154223AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'";
    const fieldIds = ['birthDate', 'infantStatus', 'deathDate'];
    const index = 2;

    const updatedExpression = updateFieldIdInExpression(expression, index, fieldIds);

    expect(updatedExpression).toEqual(
      "infantStatus_2 !== '151849AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' && infantStatus_2 !== '154223AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'",
    );
  });

  it('Should handle update of expression with ids not in repeat group', () => {
    const expression =
      "myValue > today() || myValue <= '1/1/1890' || myValue > useFieldValue('visit_date') || myValue < useFieldValue('visit_date')";
    const fieldIds = ['birthDate', 'infantStatus', 'deathDate'];
    const index = 1;

    const updatedExpression = updateFieldIdInExpression(expression, index, fieldIds);

    expect(updatedExpression).toEqual(
      "myValue > today() || myValue <= '1/1/1890' || myValue > useFieldValue('visit_date') || myValue < useFieldValue('visit_date')",
    );
  });
});

describe('cloneRepeatField', () => {
  it('does not copy text left unselected in a search list of the source row to the new row', () => {
    const group = {
      id: 'group',
      type: 'obsGroup',
      questionOptions: { rendering: 'repeating' },
      questions: [
        {
          id: 'diagnosis',
          type: 'obs',
          questionOptions: { rendering: 'ui-select-extended' },
          meta: { unselectedText: 'mala' },
        },
      ],
    } as unknown as FormField;

    const clone = cloneRepeatField(group, null, 1);

    expect(clone.questions[0].meta.unselectedText).toBeUndefined();
    expect(group.questions[0].meta.unselectedText).toBe('mala');
  });
});
