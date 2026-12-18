import { statToModifier } from '@/utils/stats';
import { modifier } from './printValues';
import type { AbilityScoreProps } from './AbilityScore.models';

export function AbilityScore({
    label,
    value,
}: AbilityScoreProps) {
    const score = value ?? 10;
    return (
        <div className="print-native-ability-score">
            <dt>{label}</dt>
            <dd>
                <strong>{score}</strong>
                <span>MOD {modifier(statToModifier(score))}</span>
            </dd>
        </div>
    );
}
