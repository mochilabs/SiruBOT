import Image from "next/image";

import { SIRU_ICONS, type SiruIconName } from "@/lib/brand-assets";
import { cn } from "@/lib/utils";

interface SiruIconProps {
	name: SiruIconName;
	size?: number;
	className?: string;
}

export function SiruIcon({ name, size = 16, className }: SiruIconProps) {
	return (
		<Image
			src={SIRU_ICONS[name]}
			alt=""
			width={size}
			height={size}
			aria-hidden
			loading="eager"
			unoptimized
			className={cn("inline-block shrink-0 object-contain", className)}
			style={{ width: size, height: size }}
		/>
	);
}
