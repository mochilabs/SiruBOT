"use client";

import { useId, useState } from "react";

import { Collapse } from "@/components/motion/primitives";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

export interface FieldRenderProps {
	id: string;
	describedBy?: string;
	invalid: boolean;
	required: boolean;
}

interface FieldProps {
	label: string;
	description?: React.ReactNode;
	error?: React.ReactNode;
	required?: boolean;
	htmlFor?: string;
	className?: string;
	children: React.ReactNode | ((props: FieldRenderProps) => React.ReactNode);
}

export function Field({ label, description, error, required = false, htmlFor, className, children }: FieldProps) {
	const autoId = useId();
	const isRenderProp = typeof children === "function";
	const id = htmlFor ?? autoId;
	const descriptionId = description ? `${id}-description` : undefined;
	const errorId = error ? `${id}-error` : undefined;
	// Keep the last message on screen while the line collapses away.
	const [shownError, setShownError] = useState(error);
	if (error && error !== shownError) setShownError(error);
	const invalid = Boolean(error);
	const describedBy = [descriptionId, errorId].filter(Boolean).join(" ") || undefined;
	const labelFor = htmlFor ?? (isRenderProp ? id : undefined);

	return (
		<div className={cn("space-y-2.5 sm:max-w-120", className)}>
			<Label htmlFor={labelFor} className="block text-sm font-medium text-muted-foreground">
				{label}
				{required && (
					<>
						<span aria-hidden className="ml-1 text-destructive">
							*
						</span>
						<span className="sr-only">(필수)</span>
					</>
				)}
			</Label>
			{isRenderProp ? (children as (props: FieldRenderProps) => React.ReactNode)({ id, describedBy, invalid, required }) : children}
			{description && (
				<p id={descriptionId} className="text-xs text-muted-foreground sm:text-sm">
					{description}
				</p>
			)}
			<Collapse open={Boolean(error)}>
				<p id={errorId} role="alert" className="text-sm font-medium text-destructive">
					{shownError}
				</p>
			</Collapse>
		</div>
	);
}
