import { Button, styled } from '@mui/material';
import { partyColors, partyFonts } from '@/theme/partyTokens';

/** Main action: yellow slab with black ink, so pink stays reserved for danger. Reads on the yellow page and on black cards. */
export const CardAction = styled(Button)({
  backgroundColor: partyColors.yellow,
  color: partyColors.black,
  border: `2px solid ${partyColors.black}`,
  boxShadow: `3px 3px 0 ${partyColors.black}`,
  borderRadius: 0,
  fontFamily: partyFonts.label,
  letterSpacing: '0.12em',
  textTransform: 'uppercase',
  minHeight: 54,
  paddingLeft: 16,
  paddingRight: 16,
  '&:hover': { backgroundColor: partyColors.white },
  '&.Mui-disabled': { backgroundColor: 'transparent', color: partyColors.mutedText, border: `2px dashed ${partyColors.darkGrey}`, boxShadow: 'none' },
  '&:focus-visible': { outline: `2px solid ${partyColors.pink}`, outlineOffset: 3 },
  '&.secondary': { backgroundColor: 'transparent', color: partyColors.yellow, borderColor: partyColors.yellow, boxShadow: 'none' },
  '&.secondary:hover': { backgroundColor: partyColors.yellow, color: partyColors.black },
}) as typeof Button;
