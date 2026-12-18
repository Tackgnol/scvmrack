import type { CharacterResponse } from '@/hooks/models';

export interface JoinForgeProps {
  pathname: string;
  token: string | null;
  onCreated: (character: CharacterResponse) => void;
  onBack: (inviteToken: string) => void;
}
