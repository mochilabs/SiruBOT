"use client";

import { Tabs as TabsPrimitive } from "@base-ui/react/tabs";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

function Tabs({ className, orientation = "horizontal", "aria-label": ariaLabel, ...props }: TabsPrimitive.Root.Props & { "aria-label"?: string }) {
	return (
		<TabsPrimitive.Root
			data-slot="tabs"
			data-orientation={orientation}
			aria-label={ariaLabel}
			className={cn("group/tabs flex gap-2 data-horizontal:flex-col", className)}
			{...props}
		/>
	);
}

const tabsListVariants = cva(
	"group/tabs-list inline-flex w-fit items-center justify-center border-0 p-0.5 text-muted-foreground",
	{
		variants: {
			variant: {
				default: "bg-muted rounded-control",
				line: "gap-1 bg-transparent rounded-none",
			},
		},
		defaultVariants: {
			variant: "line",
		},
	},
);

function TabsList({
	className,
	variant = "line",
	...props
}: TabsPrimitive.List.Props & VariantProps<typeof tabsListVariants>) {
	return (
		<TabsPrimitive.List
			data-slot="tabs-list"
			data-variant={variant}
			className={cn(tabsListVariants({ variant }), className)}
			{...props}
		/>
	);
}

function TabsTrigger({ className, ...props }: TabsPrimitive.Tab.Props) {
	return (
		<TabsPrimitive.Tab
			data-slot="tabs-trigger"
			className={cn(
				"relative inline-flex h-[calc(100%-1px)] flex-1 items-center justify-center gap-1.5 rounded-control border-0 px-3.5 py-2 text-sm font-semibold whitespace-nowrap transition-control active:scale-[0.98]",
				"hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden disabled:pointer-events-none disabled:opacity-50",
				// Base UI의 Tab은 활성일 때 data-active=""(존재 매칭)를 심는다 — [data-active=true]는 절대 매치되지 않아요.
				"data-active:text-foreground",
				"after:absolute after:bottom-[-5px] after:inset-x-0 after:h-0.5 after:bg-primary-control after:opacity-0 after:transition-opacity after:duration-effects-fast after:ease-effects-fast data-active:after:opacity-100",
				"group-data-[variant=default]/tabs-list:after:hidden group-data-[variant=default]/tabs-list:data-active:bg-background group-data-[variant=default]/tabs-list:data-active:shadow-sm group-data-[variant=default]/tabs-list:rounded-control",
				className,
			)}
			{...props}
		/>
	);
}

function TabsContent({ className, keepMounted, ...props }: TabsPrimitive.Panel.Props) {
	return <TabsPrimitive.Panel data-slot="tabs-content" className={cn("flex-1 pt-4 text-sm outline-none", className)} keepMounted={keepMounted} {...props} />;
}

export { Tabs, TabsContent, TabsList, tabsListVariants, TabsTrigger };
