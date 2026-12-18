import type { DotTrackProps } from './DotTrack.models';

export function DotTrack({
    label,
    current,
    max,
}: DotTrackProps) {
    const total = Math.max(0, max ?? current ?? 0);
    const count = Math.min(total, 24);
    const filledCount = Math.max(0, Math.min(current ?? 0, count));
    const hasOverflow = total > count;

    return (
        <div className="print-native-label-value print-native-dot-track">
            <dt>{label}</dt>
            <dd>
                <span
                    className="print-native-dots"
                    aria-label={`${label} tracker: ${filledCount}/${total}`}
                >
                    {Array.from({ length: count }, (_, index) => (
                        <span key={index} aria-hidden="true" />
                    ))}
                    {hasOverflow && <em>+{total - count}</em>}
                </span>
            </dd>
        </div>
    );
}
