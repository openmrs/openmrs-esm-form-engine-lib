import { type FormExpanded, type FormSection } from '../types';
import { isTrue } from './boolean-utils';

export function isSectionExpanded(section: FormSection, isFormExpanded: FormExpanded): FormExpanded {
  if (isFormExpanded !== undefined) {
    return isFormExpanded;
  }

  if (section?.isExpanded !== undefined && section?.isExpanded !== null) {
    return isTrue(section.isExpanded);
  }
  return true;
}

/**
 * Whether a section starts open. A section whose schema sets `isExpanded` to false (the boolean or
 * the string "false") starts collapsed; any other section follows the form-level state.
 */
export function isSectionInitiallyExpanded(section: FormSection, isFormExpanded: boolean): boolean {
  if (section?.isExpanded !== undefined && section?.isExpanded !== null && !isTrue(section.isExpanded)) {
    return false;
  }
  return isFormExpanded;
}
