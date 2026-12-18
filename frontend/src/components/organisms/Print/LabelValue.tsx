import { valueOrDash } from './printValues';
import type { LabelValueProps } from './LabelValue.models';

export function LabelValue({
    label,
    value,
}: LabelValueProps) {
    return (
        <div className="print-native-label-value">
            <dt>{label}</dt>
            <dd>{valueOrDash(value)}</dd>
        </div>
    );
}
