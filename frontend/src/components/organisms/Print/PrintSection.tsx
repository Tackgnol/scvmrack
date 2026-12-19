import type { PrintSectionProps } from './PrintSection.models';

export function PrintSection({
    title,
    children,
    className = '',
}: PrintSectionProps) {
    return (
        <section className={`print-native-section ${className}`.trim()}>
            <h2>{title}</h2>
            {children}
        </section>
    );
}
