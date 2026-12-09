import { cn } from "@/lib/utils";

export default function Container({ children, className }: { children: React.ReactNode; className?: string }) {
    return (
        <main className={cn("mx-auto w-full max-w-7xl px-4 pt-0 pb-16 sm:px-6 sm:pt-8 lg:px-8 min-h-[calc(100svh-var(--navbar-h))]", className)}>
            {children}
        </main>
    )
}
