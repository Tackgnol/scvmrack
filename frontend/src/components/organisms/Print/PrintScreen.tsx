import { useCharacter } from '@/CharacterContext/CharacterContext';
import { useErrorFeedback } from '@/components/molecules/feedback/ErrorFeedbackProvider';
import { Seo } from '@/seo/Seo';
import { getUserFacingApiErrorMessage, isApiForbidden, isApiNotFound, isApiUnauthorized, isUnexpectedApiError } from '@/utils/errorUtils';
import { Box, Button, Stack } from '@mui/material';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { PrintSheet } from './PrintSheet';
import { usePrintCharacter } from '@/hooks/usePrintCharacter';
import type { PrintScreenProps } from './PrintScreen.models';

export function PrintScreen({ onHome, onRestore }: PrintScreenProps) {
    const {
        character,
        characterId,
        lastCharacterId,
        isLoading,
        error,
        recoverInvalidCharacter,
    } = useCharacter();
    const { t } = useTranslation();
    const { showUnexpectedError } = useErrorFeedback();

    const handlePrint = usePrintCharacter();
    const effectiveId = characterId || lastCharacterId;

    useEffect(() => {
        if (!characterId && lastCharacterId) {
            onRestore(lastCharacterId);
        }
    }, [characterId, lastCharacterId, onRestore]);

    useEffect(() => {
        document.body.classList.add('print-route-active');
        return () => {
            document.body.classList.remove('print-route-active');
        };
    }, []);

    useEffect(() => {
        if (character || isLoading || !error || !isUnexpectedApiError(error)) {
            return;
        }

        showUnexpectedError(error, {
            source: 'print_page',
            operation: 'load_character_for_print',
            characterId: effectiveId,
        });
    }, [character, effectiveId, error, isLoading, showUnexpectedError]);

    const handleBack = () => {
        if (!character && error && (isApiNotFound(error) || isApiForbidden(error))) {
            void recoverInvalidCharacter();
            return;
        }
        onHome(effectiveId);
    };

    const emptyMessage = (() => {
        if (isLoading) {
            return t('common.loading', 'Loading...');
        }

        if (error && isApiForbidden(error)) {
            return t(
                'characters.accessDeniedDescription',
                'This scvm belongs to another session or account. Generate a new one or open one of yours.'
            );
        }

        if (error && !isApiNotFound(error) && !isApiUnauthorized(error)) {
            return getUserFacingApiErrorMessage(error, t, 'Failed to load character');
        }

        return t('characters.notFound', 'Scvm not found');
    })();

    return (
        <>
            <Seo
                title="Printable Character Sheet"
                description="Printer friendly Mork Borg character sheet."
                path="/print"
                noIndex
            />
            <Box className="print-route-page">
                <Stack
                    className="print-toolbar print-hidden"
                    direction="row"
                    spacing={1}
                    justifyContent="center"
                    sx={{ mb: 2 }}
                >
                    <Button variant="outlined" onClick={handleBack}>
                        {t('nav.home')}
                    </Button>
                    <Button variant="contained" onClick={handlePrint}>
                        {t('actions.print')}
                    </Button>
                </Stack>

                <Box className="print-sheet print-a4-sheet">
                    {character ? (
                        <PrintSheet character={character} />
                    ) : (
                        <div className="print-native-empty-page">
                            {emptyMessage}
                        </div>
                    )}
                </Box>
            </Box>
        </>
    );
}
