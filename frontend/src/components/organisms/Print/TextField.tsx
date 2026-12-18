import type { TextFieldProps } from './TextField.models';

export function TextField({
    label,
    value,
}: TextFieldProps) {
    if (!value) {
        return null;
    }

    return (
        <div className="print-native-text-field">
            <dt>{label}</dt>
            <dd>{value}</dd>
        </div>
    );
}
