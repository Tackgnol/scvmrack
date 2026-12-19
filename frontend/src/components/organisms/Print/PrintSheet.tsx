import { MISERY_MARKS, normalizeMiseryCount } from '@/components/molecules/character/miseryTrackUtils';
import { isConsumableUseItem, isPetItem, isScrollItem } from '@/utils/equipmentSections';
import { formatDice } from '@/components/equipped/formatDice';
import { useTranslation } from 'react-i18next';
import { STAT_KEYS, valueOrDash, getAbilityIdentityKey, withOccurrenceKeys } from './printValues';
import { PrintSection } from './PrintSection';
import { LabelValue } from './LabelValue';
import { DotTrack } from './DotTrack';
import { TextField } from './TextField';
import { EquipmentList } from './EquipmentList';
import { UsesList } from './UsesList';
import { ModifierList } from './ModifierList';
import { AbilityScore } from './AbilityScore';
import type { PrintSheetProps } from './PrintSheet.models';

export function PrintSheet({ character }: PrintSheetProps) {
    const { t } = useTranslation();
    const miseryCount = normalizeMiseryCount(character.miseryCount);
    const equipment = character.equipment ?? [];
    const storage = character.storage ?? [];
    const scrolls = equipment.filter(isScrollItem);
    const pets = equipment.filter(isPetItem);
    const consumables = equipment.filter(isConsumableUseItem);
    const onHand = equipment.filter(
        (item) =>
            !isScrollItem(item) &&
            !isPetItem(item) &&
            !isConsumableUseItem(item),
    );
    const equippedWeapons = (character.equippedWeapons ?? []).filter((weapon) => weapon !== null);
    const printedWeapons = equippedWeapons.length > 0
        ? equippedWeapons
        : [{ name: t('equipment.unarmed'), dice: [2] }];
    const hasModifiers =
        (character.computedModifiers ?? []).length > 0 ||
        (character.modifiers ?? []).length > 0;

    return (
        <article className="print-native-sheet">
            <header className="print-native-header">
                <div>
                    <p className="print-native-brand-line">
                        <span>SCVMRACK</span>
                        <span>visit us at scvmrack.rpgtools.co</span>
                    </p>
                    <h1>{valueOrDash(character.name)}</h1>
                </div>
                <div>
                    <p>{t('app.subtitle')}</p>
                    <strong>{valueOrDash(character.className)}</strong>
                    {character.classAttribution && <p>{character.classAttribution}</p>}
                    {character.classContentRemoved && <p>{t('character.classContentRemoved')}</p>}
                </div>
            </header>

            <dl className="print-native-summary">
                <DotTrack label={t('stats.hitPoints')} current={character.currentHp} max={character.maxHp} />
                <DotTrack label={t('stats.omens')} current={character.omens} max={character.maxOmens} />
                <LabelValue label={t('stats.silver')} value={character.silver} />
                <DotTrack label={t('stats.encumbrance')} current={character.encumbrance} max={character.maxEncumbrance} />
                <LabelValue label={t('stats.toDodge')} value={character.drToDodge} />
                <LabelValue label={t('stats.toHitMelee')} value={character.drToMelee} />
                <LabelValue label={t('stats.toHitRanged')} value={character.drToRanged} />
                {printedWeapons.map((weapon, index) => (
                    <LabelValue
                        key={index}
                        label={t('equipment.weapon')}
                        value={`${weapon.name ?? t('equipment.none')} ${formatDice(weapon.dice)}`.trim()}
                    />
                ))}
                <LabelValue label={t('equipment.armorLabel')} value={character.equippedArmor?.name ?? t('equipment.unarmored')} />
            </dl>

            <main className="print-native-grid">
                <div>
                    <PrintSection title={t('character.abilities', 'Abilities')}>
                        <dl className="print-native-stats">
                            {STAT_KEYS.map((stat) => (
                                <AbilityScore
                                    key={stat}
                                    label={t(`attributes.${stat}`)}
                                    value={character[stat]}
                                />
                            ))}
                        </dl>
                    </PrintSection>

                    <PrintSection
                        title={t('character.classAbilities', 'Class Abilities')}
                        className="print-native-breakable"
                    >
                        <ol className="print-native-list print-native-numbered">
                            {withOccurrenceKeys(
                                character.abilities ?? [],
                                getAbilityIdentityKey,
                            ).map(({ item: ability, key }) => (
                                <li key={key}>
                                    <strong>{ability.name ?? '-'}</strong>
                                    {ability.description && <span>{ability.description}</span>}
                                    {ability.comment && <span>{ability.comment}</span>}
                                    {ability.table && (
                                        <ol
                                            className="print-native-ability-table"
                                            aria-label={t('abilityTable.toggle', 'd{{die}} table', { die: ability.table.die })}
                                        >
                                            {ability.table.rows.map((row) => (
                                                <li key={row.roll}>
                                                    <b>{row.roll}</b>
                                                    <span>
                                                        {row.text}
                                                        {row.itemName &&
                                                            ` (${t('abilityTable.gives', 'Gives {{item}}', { item: row.itemName })})`}
                                                    </span>
                                                </li>
                                            ))}
                                        </ol>
                                    )}
                                </li>
                            ))}
                        </ol>
                    </PrintSection>

                    <PrintSection title={t('traits.title')}>
                        <dl className="print-native-fields">
                            <TextField label={t('traits.trait1')} value={character.trait1} />
                            <TextField label={t('traits.trait2')} value={character.trait2} />
                            <TextField label={t('traits.habit')} value={character.habit} />
                            <TextField label={t('traits.bodyDescription')} value={character.bodyDescription} />
                            <TextField label={t('traits.tale')} value={character.tale} />
                            <TextField label={t('character.origin')} value={character.origin} />
                        </dl>
                    </PrintSection>

                    {hasModifiers && (
                        <ModifierList
                            computed={character.computedModifiers ?? []}
                            custom={character.modifiers ?? []}
                        />
                    )}
                </div>

                <div>
                    <PrintSection title={t('equipment.onHand')}>
                        <EquipmentList items={onHand} />
                    </PrintSection>

                    {storage.length > 0 && (
                        <PrintSection title={t('equipment.storedItems')}>
                            <EquipmentList items={storage} />
                        </PrintSection>
                    )}

                    {scrolls.length > 0 && (
                        <PrintSection title={t('powers.title')}>
                            <UsesList items={scrolls} />
                        </PrintSection>
                    )}

                    {pets.length > 0 && (
                        <PrintSection title={t('pets.title')}>
                            <EquipmentList items={pets} />
                        </PrintSection>
                    )}

                    {consumables.length > 0 && (
                        <PrintSection title={t('consumables.title')}>
                            <UsesList items={consumables} />
                        </PrintSection>
                    )}
                </div>
            </main>

            <PrintSection title={t('miseries.title')}>
                <div className="print-native-miseries">
                    <div className="print-native-misery-marks" aria-label={t('miseries.title')}>
                        {MISERY_MARKS.map((roman, index) => (
                            <span
                                key={roman}
                                className={index < miseryCount ? 'is-struck' : ''}
                            >
                                {roman}
                            </span>
                        ))}
                    </div>
                    <strong>
                        {miseryCount} / {MISERY_MARKS.length}
                    </strong>
                </div>
            </PrintSection>

            <PrintSection title={t('notes.title')} className="print-native-notes">
                <p>{character.notes || ''}</p>
            </PrintSection>
        </article>
    );
}
