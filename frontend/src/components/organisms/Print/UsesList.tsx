import { itemName, usesIdentityKey, withOccurrenceKeys } from './printValues';
import type { UsesListProps } from './UsesList.models';

export function UsesList({ items }: UsesListProps) {
    if (items.length === 0) {
        return <p className="print-native-empty">-</p>;
    }

    return (
        <ul className="print-native-list print-native-uses">
            {withOccurrenceKeys(items, usesIdentityKey).map(({ item, key }) => (
                <li key={key}>
                    <div>
                        <strong>{itemName(item)}</strong>
                        {item.description && <span>{item.description}</span>}
                    </div>
                    {(item.uses ?? []).length > 0 && (
                        <div className="print-native-pips" aria-label="uses">
                            {(item.uses ?? []).map((used, useIndex) => (
                                <span
                                    key={useIndex}
                                    className={used ? 'is-used' : undefined}
                                />
                            ))}
                        </div>
                    )}
                </li>
            ))}
        </ul>
    );
}
