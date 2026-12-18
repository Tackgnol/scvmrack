import { useIsFetching, useIsMutating } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

export function useNetworkActivityIndicator() {
    const isFetching = useIsFetching();
    const isMutating = useIsMutating();
    const isBusy = isFetching + isMutating > 0;
    const [isVisible, setIsVisible] = useState(false);
    const showTimeoutRef = useRef<number | null>(null);
    const hideTimeoutRef = useRef<number | null>(null);
    const visibleSinceRef = useRef<number | null>(null);

    useEffect(() => {
        const SHOW_DELAY_MS = 150;
        const MIN_VISIBLE_MS = 500;

        if (isBusy) {
            if (!isVisible && showTimeoutRef.current === null) {
                showTimeoutRef.current = window.setTimeout(() => {
                    setIsVisible(true);
                    visibleSinceRef.current = Date.now();
                    showTimeoutRef.current = null;
                }, SHOW_DELAY_MS);
            }
        } else {
            if (showTimeoutRef.current !== null) {
                window.clearTimeout(showTimeoutRef.current);
                showTimeoutRef.current = null;
            }
            if (isVisible) {
                const elapsed = Date.now() - (visibleSinceRef.current ?? Date.now());
                const remaining = Math.max(0, MIN_VISIBLE_MS - elapsed);
                hideTimeoutRef.current = window.setTimeout(() => {
                    setIsVisible(false);
                    visibleSinceRef.current = null;
                    hideTimeoutRef.current = null;
                }, remaining);
            }
        }

        return () => {
            if (showTimeoutRef.current !== null) {
                window.clearTimeout(showTimeoutRef.current);
                showTimeoutRef.current = null;
            }
            if (hideTimeoutRef.current !== null) {
                window.clearTimeout(hideTimeoutRef.current);
                hideTimeoutRef.current = null;
            }
        };
    }, [isBusy, isVisible]);

    return isVisible;
}
