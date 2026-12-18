import { useTranslation } from 'react-i18next';
import { modifier } from './printValues';
import { PrintSection } from './PrintSection';
import type { ModifierListProps } from './ModifierList.models';

export function ModifierList({
    computed,
    custom,
}: ModifierListProps) {
    const { t } = useTranslation();
    const rows = [
        ...computed.map((item) => ({
            name: item.originName ?? item.source ?? item.originKey ?? t('modifiers.computed.unknownOrigin'),
            value: item.value,
            statistic: item.statistic,
            note: item.exclude?.length
                ? t('modifiers.excludes', 'Excludes: {{list}}', {
                      list: item.exclude
                          .map((ctx) => t(`modifiers.exclude.${ctx}`, ctx))
                          .join(', '),
                  })
                : undefined,
        })),
        ...custom.map((item) => ({
            name: item.name ?? item.source ?? t('modifiers.name'),
            value: item.value,
            statistic: item.statistic,
            note: item.comment,
        })),
    ];

    if (rows.length === 0) {
        return null;
    }

    return (
        <PrintSection title={t('modifiers.title')}>
            <table className="print-native-table">
                <thead>
                <tr>
                    <th>{t('modifiers.name')}</th>
                    <th>{t('modifiers.statistic')}</th>
                    <th>{t('modifiers.value')}</th>
                    <th>{t('modifiers.comment')}</th>
                </tr>
                </thead>
                <tbody>
                {rows.map((row, index) => (
                    <tr key={`${row.name}-${index}`}>
                        <td>{row.name}</td>
                        <td>{row.statistic ? t(`attributes.${row.statistic}`, row.statistic) : '-'}</td>
                        <td>{modifier(row.value)}</td>
                        <td>{row.note ?? '-'}</td>
                    </tr>
                ))}
                </tbody>
            </table>
        </PrintSection>
    );
}
