import type { BacklogFilterOptions } from '@repo/contracts';
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from '@repo/ui';
import { useTranslations } from 'use-intl';

/**
 * La serie da filtrare, una alla volta: gli attributi sono in AND, e due serie
 * insieme darebbero quasi sempre zero giochi.
 */
export function SeriesCombobox({
  series,
  value,
  onValueChange,
  'aria-label': ariaLabel,
}: {
  series: BacklogFilterOptions['attributes'];
  value: number | null;
  onValueChange: (value: number | null) => void;
  'aria-label': string;
}) {
  const t = useTranslations('filters');
  const names = new Map(series.map((row) => [String(row.id), row.name]));
  const label = (id: string) => names.get(id) ?? id;

  return (
    <Combobox
      items={[...names.keys()]}
      value={value === null ? null : String(value)}
      onValueChange={(id) => onValueChange(id === null ? null : Number(id))}
      itemToStringLabel={label}
    >
      <ComboboxInput
        aria-label={ariaLabel}
        placeholder={t('seriesPlaceholder')}
        showClear
        clearLabel={t('seriesClear')}
        width="100%"
      />
      <ComboboxContent>
        <ComboboxEmpty>{t('seriesEmpty')}</ComboboxEmpty>
        <ComboboxList>
          {(id: string) => (
            <ComboboxItem key={id} value={id}>
              {label(id)}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
