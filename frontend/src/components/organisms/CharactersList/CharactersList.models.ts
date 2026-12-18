export interface CharactersListProps {
    onOpen: (id?: string) => Promise<void>;
    onBack: (url: string) => void;
}
