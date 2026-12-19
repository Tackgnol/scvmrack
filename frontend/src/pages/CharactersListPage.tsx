import { CharactersList } from '@/components/organisms/CharactersList/CharactersList';
import { appHistory } from '@/router/history';
import { buildHomeCallbackUrl } from '@/router/navigation';

const handleOpenCharacter = async (id?: string) => {
    if (!id) {
        return;
    }
    await appHistory.push(buildHomeCallbackUrl(id));
    // History writes are throttled internally; flush to avoid stale route/query reads.
    appHistory.flush();
};

export function CharactersListPage() {
    return <CharactersList onOpen={handleOpenCharacter} onBack={url => appHistory.push(url)} />;
}
