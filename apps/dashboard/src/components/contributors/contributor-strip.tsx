import Image from "next/image";

import { cn } from "@/lib/utils";

interface StripContributor {
  login: string;
  avatar_url: string;
  html_url: string;
  contributions: number;
}

export function ContributorStrip({ contributors }: { contributors: StripContributor[] }) {
  return (
    <ul className="scrollbar-none flex snap-x gap-4 overflow-x-auto py-1" aria-label="만든 사람들">
      {contributors.map((author, index) => (
        <li key={author.login} className="w-24 shrink-0 snap-start">
          <a
            href={author.html_url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex flex-col items-center gap-1 rounded-row py-2 text-center transition-colors duration-fast hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          >
            <Image src={author.avatar_url} alt="" width={40} height={40} className="size-10 rounded-full" unoptimized />
            <span className="w-full truncate px-1 text-xs font-semibold text-foreground">{author.login}</span>
            <span className={cn("text-xs tabular-nums", index === 0 ? "font-bold text-primary-text" : "text-muted-foreground")}>
              {author.contributions.toLocaleString()}회
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
}
