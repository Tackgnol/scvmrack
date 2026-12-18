import type { IncomingHttpHeaders } from 'node:http';
import type { ObrCharacterAccessContext } from '../types/obr-character-access.js';

const MAX_OBR_HEADER_LENGTH = 256;

export function readObrCharacterAccessHeaders(
  headers: IncomingHttpHeaders
): ObrCharacterAccessContext | null {
  const roomId = readHeader(headers['x-obr-room-id']);
  const playerId = readHeader(headers['x-obr-player-id']);
  if (!roomId || !playerId) {
    return null;
  }

  return {
    roomId,
    playerId,
    connectionId: readHeader(headers['x-obr-connection-id']),
  };
}

function readHeader(value: string | string[] | undefined): string | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (typeof raw !== 'string') {
    return null;
  }

  const trimmed = raw.trim();
  if (
    trimmed.length === 0 ||
    trimmed.length > MAX_OBR_HEADER_LENGTH
  ) {
    return null;
  }

  return trimmed;
}
