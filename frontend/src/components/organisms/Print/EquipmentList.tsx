import { aggregateItems } from '@/utils/aggregateItems';
import { itemName, equipmentIdentityKey, withOccurrenceKeys } from './printValues';
import type { EquipmentListProps } from './EquipmentList.models';

export function EquipmentList({ items }: EquipmentListProps) {
    if (items.length === 0) {
        return <p className="print-native-empty">-</p>;
    }

    const aggregated = aggregateItems(items);

    return (
        <ul className="print-native-list">
            {withOccurrenceKeys(
                aggregated,
                ({ item }) => equipmentIdentityKey(item),
            ).map(({ item: { item, quantity }, key }) => {
                const displayName =
                    quantity > 1
                        ? `${quantity}x ${item.name ?? item.key ?? '-'}`
                        : itemName(item);
                return (
                    <li key={key}>
                        <strong>{displayName}</strong>
                        {item.description && <span>{item.description}</span>}
                        {item.comments && <span>{item.comments}</span>}
                    </li>
                );
            })}
        </ul>
    );
}
