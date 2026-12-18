import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { debounce } from 'lodash-es';
import { ComboBox, DropdownSkeleton, Layer, InlineLoading } from '@carbon/react';
import { useTranslation } from 'react-i18next';
import { useWatch } from 'react-hook-form';
import { type OpenmrsResource } from '@openmrs/esm-framework';
import { getControlTemplate } from '../../../registry/inbuilt-components/control-templates';
import { getRegisteredDataSource } from '../../../registry/registry';
import { isEmpty } from '../../../validators/form-validator';
import { isTrue } from '../../../utils/boolean-utils';
import { isViewMode } from '../../../utils/common-utils';
import { shouldUseInlineLayout } from '../../../utils/form-helper';
import { type DataSource, type FormField, type FormFieldInputProps } from '../../../types';
import { useFormProviderContext } from '../../../provider/form-provider';
import useDataSourceDependentValue from '../../../hooks/useDataSourceDependentValue';
import FieldLabel from '../../field-label/field-label.component';
import FieldValueView from '../../value/view/field-value-view.component';
import styles from './ui-select-extended.scss';

const UiSelectExtended: React.FC<FormFieldInputProps> = ({ field, errors, warnings, setFieldValue }) => {
  const { t } = useTranslation();
  const [items, setItems] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const isProcessingSelection = useRef(false);
  const [dataSource, setDataSource] = useState(null);
  const [config, setConfig] = useState({});
  const dataSourceDependentValue = useDataSourceDependentValue(field);
  const isSearchable = isTrue(field.questionOptions.isSearchable);
  const {
    layoutType,
    sessionMode,
    workspaceLayout,
    methods: { control, getFieldState, getValues },
  } = useFormProviderContext();

  const value = useWatch({ control, name: field.id, exact: true });
  const { isDirty } = getFieldState(field.id);

  const isInline = useMemo(() => {
    if (isViewMode(sessionMode) || isTrue(field.readonly)) {
      return shouldUseInlineLayout(field.inlineRendering, layoutType, workspaceLayout, sessionMode);
    }
    return false;
  }, [sessionMode, field.readonly, field.inlineRendering, layoutType, workspaceLayout]);

  const selectedItem = useMemo(() => items.find((item) => item.uuid == value) || null, [items, value]);

  const searchGeneration = useRef(0);
  // The term the listed items are the search results for
  const resultsTerm = useRef<string>(null);
  // Counts the times the field is left and the typing that follows, so that a check started on leaving
  // the field is dropped once it is no longer the latest
  const leaveCheck = useRef(0);
  const comboBoxActions = useRef(null);

  const debouncedSearch = useMemo(
    () =>
      debounce((searchTerm: string, dataSource: DataSource<OpenmrsResource>) => {
        const generation = searchGeneration.current;
        setIsSearching(true);

        dataSource
          .fetchData(searchTerm, config)
          .then((dataItems) => {
            if (generation !== searchGeneration.current) {
              return;
            }
            resultsTerm.current = searchTerm;
            if (dataItems.length) {
              setItems((currentItems) => {
                const currentValue = getValues(field.id);
                const currentSelectedItem = currentItems.find((item) => item.uuid == currentValue);
                const newItems = dataItems.map((item) => dataSource.toUuidAndDisplay(item, config));
                if (currentSelectedItem && !newItems.some((item) => item.uuid == currentSelectedItem.uuid)) {
                  newItems.unshift(currentSelectedItem);
                }
                return newItems;
              });
            }
            setIsSearching(false);
          })
          .catch((err) => {
            if (generation !== searchGeneration.current) {
              return;
            }
            console.error(err);
            setIsSearching(false);
          });
      }, 300),
    [config, field.id, getValues],
  );

  const searchTermHasMatchingItem = useCallback(
    (searchTerm: string) => {
      return items.some((item) => item.display?.toLowerCase().includes(searchTerm.toLowerCase()));
    },
    [items],
  );

  useEffect(() => {
    const dataSource = field.questionOptions?.datasource?.name;
    setConfig(
      dataSource
        ? field.questionOptions.datasource?.config
        : getControlTemplate(field.questionOptions.rendering)?.datasource?.config,
    );
    getRegisteredDataSource(dataSource ? dataSource : field.questionOptions.rendering).then((ds) => setDataSource(ds));
  }, [field.questionOptions?.datasource]);

  useEffect(() => {
    let ignore = false;

    // If not searchable, preload the items
    if (dataSource && !isTrue(field.questionOptions.isSearchable)) {
      setItems([]);
      setIsLoading(true);

      dataSource
        .fetchData(null, { ...config, referencedValue: dataSourceDependentValue })
        .then((dataItems) => {
          if (!ignore) {
            setItems(dataItems.map((item) => dataSource.toUuidAndDisplay(item, config)));
            setIsLoading(false);
          }
        })
        .catch((err) => {
          if (!ignore) {
            console.error(err);
            setIsLoading(false);
            setItems([]);
          }
        });
    }

    return () => {
      ignore = true;
    };
  }, [dataSource, config, dataSourceDependentValue]);

  useEffect(() => {
    if (dataSource && isSearchable && !isEmpty(searchTerm) && !searchTermHasMatchingItem(searchTerm)) {
      debouncedSearch(searchTerm, dataSource);
    } else {
      setIsSearching(false);
    }
    return () => {
      debouncedSearch.cancel();
      searchGeneration.current++;
    };
  }, [dataSource, searchTerm, isSearchable, debouncedSearch]);

  useEffect(() => {
    let ignore = false;
    if (value && !isDirty && dataSource && isSearchable && !items.length) {
      // For search-based instances, fetch the initial item to resolve its display property
      setIsLoading(true);
      dataSource
        .fetchSingleItem(value, config)
        .then((item) => {
          if (!ignore) {
            setItems([dataSource.toUuidAndDisplay(item, config)]);
            setIsLoading(false);
          }
        })
        .catch((error) => {
          if (!ignore) {
            console.error(error);
            setIsLoading(false);
          }
        });
    }

    return () => {
      ignore = true;
    };
  }, [value, isDirty, dataSource, isSearchable, items, config]);

  /** Selects an item as a click in the list does, whether or not it is currently listed. */
  const pickItem = (item: OpenmrsResource) => {
    setItems((currentItems) =>
      currentItems.some((currentItem) => currentItem.uuid == item.uuid) ? currentItems : [item, ...currentItems],
    );
    if (getValues(field.id) == item.uuid) {
      setUnselectedText(field, undefined);
      setFieldValue(item.uuid);
    }
    // The combobox calls onChange when the item differs from the selected one, and shows the item's text
    comboBoxActions.current?.selectItem(item);
  };

  if (isLoading) {
    return <DropdownSkeleton />;
  }

  return isViewMode(sessionMode) || isTrue(field.readonly) ? (
    <FieldValueView
      label={t(field.label)}
      value={value ? getItemText(items.find((item) => item.uuid == value)) : value}
      conceptName={field.meta?.concept?.display}
      isInline={isInline}
    />
  ) : (
    !field.isHidden && (
      <div className={styles.boldedLabel}>
        <Layer>
          <ComboBox
            id={field.id}
            titleText={<FieldLabel field={field} />}
            items={items}
            itemToElement={(item) => (
              <span className={styles.item}>
                {item?.code && <span className={styles.code}>{item.code}</span>}
                <span className={styles.label}>{item?.display}</span>
              </span>
            )}
            itemToString={getItemText}
            selectedItem={selectedItem}
            placeholder={isSearchable ? t('search', 'Search') + '...' : null}
            onChange={({ selectedItem }) => {
              debouncedSearch.cancel();
              searchGeneration.current++;
              setIsSearching(false);
              isProcessingSelection.current = true;
              setUnselectedText(field, undefined);
              setFieldValue(selectedItem?.uuid);
            }}
            disabled={field.isDisabled}
            readOnly={isTrue(field.readonly)}
            invalid={errors.length > 0}
            invalidText={errors.length && errors[0].message}
            onInputChange={(value) => {
              if (isProcessingSelection.current) {
                // Notes:
                // When the user selects a value, both the onChange and onInputChange functions are invoked sequentially.
                // Issue: onInputChange modifies the search term, unnecessarily triggering a search.
                isProcessingSelection.current = false;
                return;
              }
              if (document.activeElement === document.getElementById(field.id)) {
                // The user is typing again, so a check started when the field was left no longer applies
                leaveCheck.current++;
              }
              if (field.questionOptions.isSearchable) {
                setSearchTerm(value);
              }
            }}
            onBlur={(event) => {
              // Notes:
              // There is an issue with the onBlur event where the value is not persistently set to null when the user clears the input field.
              // This is a workaround to ensure that the value is set to null when the user clears the input field.
              const typedText = event.target.value;
              const check = ++leaveCheck.current;
              if (!typedText) {
                setUnselectedText(field, undefined);
                setFieldValue(null);
                return;
              }
              if (selectedItem && typedText === getItemText(selectedItem)) {
                if (field.meta?.unselectedText) {
                  setUnselectedText(field, undefined);
                  setFieldValue(value);
                }
                return;
              }
              // The input holds text that is not the selected item. The combobox discards such text, so
              // without this the form would save without it (or with the previously selected item) and
              // give no sign. The text is resolved against the items found for it:
              // - it is the full text of exactly one item: that item is selected;
              // - it matches no item and an item is already selected: the selected item is shown again;
              // - otherwise it is recorded on the field, which fails validation until the user selects an
              //   item or clears the input.
              const previouslySelectedItem = selectedItem;
              const resolve = (foundItems: Array<OpenmrsResource>) => {
                const matchingItems = findItemsMatchingText(foundItems, typedText);
                if (matchingItems.length === 1) {
                  pickItem(matchingItems[0]);
                } else if (!matchingItems.length && previouslySelectedItem) {
                  if (field.meta?.unselectedText) {
                    setUnselectedText(field, undefined);
                    setFieldValue(getValues(field.id));
                  }
                  comboBoxActions.current?.selectItem(previouslySelectedItem);
                } else {
                  setUnselectedText(field, typedText);
                  // Setting the value again validates the field, so the error shows before the form is saved
                  setFieldValue(getValues(field.id));
                }
              };
              if (!isSearchable || resultsTerm.current === typedText) {
                resolve(items);
                return;
              }
              // The listed items are not the results for this text (the search is debounced, or was
              // skipped). Block the save until the data source has answered for it.
              setUnselectedText(field, typedText);
              setFieldValue(value);
              const valueOnLeaving = value;
              dataSource
                ?.fetchData(typedText, config)
                .then((dataItems) => {
                  const isLatest =
                    check === leaveCheck.current &&
                    field.meta?.unselectedText === typedText &&
                    getValues(field.id) === valueOnLeaving;
                  if (isLatest) {
                    resolve(dataItems.map((item) => dataSource.toUuidAndDisplay(item, config)));
                  }
                })
                .catch((error) => console.error(error));
            }}
            downshiftActions={comboBoxActions}
          />
          {isSearching && <InlineLoading className={styles.loader} description={t('searching', 'Searching') + '...'} />}
        </Layer>
      </div>
    )
  );
};

export default UiSelectExtended;

/**
 * Records on the field the text that was typed into it without selecting an item from the list, or
 * clears it. The `form_field` validator fails the field while it is set.
 */
export function setUnselectedText(field: FormField, text: string | undefined) {
  if (!field.meta) {
    field.meta = {};
  }
  field.meta.unselectedText = text || undefined;
}

/**
 * Returns the items whose full text (as shown in the input) or display equals the given text,
 * ignoring case and surrounding or repeated whitespace. An item listed twice is returned once.
 */
export function findItemsMatchingText<T extends { uuid?: string; code?: string; display?: string }>(
  items: Array<T>,
  text: string,
): Array<T> {
  const wanted = normalizeText(text);
  if (!wanted) {
    return [];
  }
  const matches = items.filter(
    (item) => item && [getItemText(item), item.display].some((name) => name && normalizeText(name) === wanted),
  );
  return matches.filter((item, index) => matches.findIndex((other) => other.uuid == item.uuid) === index);
}

function normalizeText(text: string): string {
  return (text ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase();
}

export function getItemText(item?: { code?: string; display?: string }): string {
  return item?.code ? `${item.code} ${item.display}` : item?.display ?? '';
}
