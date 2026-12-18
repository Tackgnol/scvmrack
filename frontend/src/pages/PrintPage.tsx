import { PrintScreen } from '@/components/organisms/Print/PrintScreen';
import { appHistory } from '@/router/history';
import { buildHomeCallbackUrl, buildPrintCallbackUrl } from '@/router/navigation';

function restorePrint(id: string) {
    void appHistory.replace(buildPrintCallbackUrl(id));
}

export function PrintPage() {
    return (
        <PrintScreen
            onRestore={restorePrint}
            onHome={id => appHistory.push(buildHomeCallbackUrl(id))}
        />
    );
}
