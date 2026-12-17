import { Box, CircularProgress, styled } from '@mui/material';
import { partyColors } from '@/theme/partyTokens';

export const CenterRow = styled(Box)({
  display: 'flex',
  justifyContent: 'center',
  paddingTop: 32,
  paddingBottom: 32,
});

export const Spinner = styled(CircularProgress)({
  color: partyColors.pink,
});
