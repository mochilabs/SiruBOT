import { cn } from "@/lib/utils";

// appShell: from expanded up the page fills the window edge to edge (its own sidebar holds the site chrome).
export default function Container({ children, className, wide, appShell }: { children: React.ReactNode; className?: string; wide?: boolean; appShell?: boolean }) {
    return (
        <main className={cn("mx-auto w-full max-w-7xl px-(--page-margin) pt-0 pb-16 sm:pt-8 min-h-[calc(100svh-var(--navbar-h))]", wide && !appShell && "xlarge:max-w-(--page-max-xl)", appShell && "expanded:max-w-none expanded:px-0 expanded:pt-0 expanded:pb-0 expanded:min-h-svh", className)}>
            {children}
        </main>
    )
}
