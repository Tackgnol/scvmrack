import { type ComputedModifier, type CustomModifier } from '@/hooks/models';

export interface ModifierListProps {
    computed: ComputedModifier[];
    custom: CustomModifier[];
}
