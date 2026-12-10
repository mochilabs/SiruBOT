import { cn } from "@/lib/utils";

export default function Container({ children, className, wide }: { children: React.ReactNode; className?: string; wide?: boolean }) {
    return (
        <main className={cn("mx-auto w-full max-w-7xl px-(--page-margin) pt-0 pb-16 sm:pt-8 min-h-[calc(100svh-var(--navbar-h))]", wide && "xlarge:max-w-(--page-max-xl)", className)}>
            {children}
        </main>
    )
}
