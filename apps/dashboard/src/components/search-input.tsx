"use client";

import { useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Search, X } from "lucide-react";

import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { useDebounce } from "@/hooks/use-debounce";
import { cn } from "@/lib/utils";
import { useSearchStore } from "@/store/use-search-store";

export function SearchInput({ 
	placeholder = "어떤 노래를 찾아볼까요?",
	className = "",
	basePath = "/track"
}: { 
	placeholder?: string;
	className?: string;
	basePath?: string;
}) {
	const router = useRouter();
	const searchParams = useSearchParams();
	const { value, setValue, clear } = useSearchStore();
	const debouncedValue = useDebounce<string>(value, 400);

	useEffect(() => {
		const urlQuery = searchParams.get("query") || "";
		if (urlQuery !== value) {
			setValue(urlQuery);
		}
		// Mount only: seed the store from the URL once; after that the effect below drives the URL from the store.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	useEffect(() => {
		const currentQuery = searchParams.get("query") || "";
		
		if (currentQuery === debouncedValue) {
			return;
		}

		const params = new URLSearchParams(searchParams.toString());
		if (debouncedValue) {
			params.set("query", debouncedValue);
		} else {
			params.delete("query");
		}
		
		params.delete("page"); 

		const search = params.toString();
		const queryStr = search ? `?${search}` : "";
		
		router.push(`${basePath}${queryStr}`, { scroll: false });
	}, [debouncedValue, router, searchParams, basePath]);

	return (
		<InputGroup className={cn("h-12 w-full bg-input sm:h-14", className)}>
			<InputGroupAddon className="pl-3.5 group-focus-within/input-group:text-primary-text">
				<Search className="h-5 w-5" aria-hidden />
			</InputGroupAddon>
			<InputGroupInput
				type="text"
				value={value}
				onChange={(e: React.ChangeEvent<HTMLInputElement>) => setValue(e.target.value)}
				placeholder={placeholder}
				className="h-12 text-base font-medium sm:h-14 sm:text-lg"
			/>
			{value ? (
				<InputGroupAddon align="inline-end" className="pr-3">
					<InputGroupButton
						size="icon-xs"
						onClick={clear}
						aria-label="검색어 지우기"
						className="h-6 w-6 rounded-full text-muted-foreground hover:bg-primary-control/10 hover:text-primary-text"
					>
						<X className="h-4 w-4" aria-hidden />
					</InputGroupButton>
				</InputGroupAddon>
			) : null}
		</InputGroup>
	);
}
