"use client";

import { forwardRef } from "react";
import { Button as ButtonPrimitive } from "@base-ui/react/button";

import { type SubmitIconState,SubmitStateIcon } from "@/components/motion/form-icons";
import { type ButtonVariantProps,buttonVariants } from "@/components/ui/button-variants";
import { cn } from "@/lib/utils";

export interface ButtonProps extends ButtonPrimitive.Props, ButtonVariantProps {
	loading?: boolean;
	status?: SubmitIconState;
	active?: boolean;
	icon?: React.ReactNode;
}

const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
	{ className, variant = "default", size = "default", loading = false, status, active = false, icon, children, disabled, type = "button", ...props },
	ref,
) {
	const isIconVariant = variant === "icon";

	return (
		<ButtonPrimitive
			ref={ref}
			type={type}
			data-slot="button"
			data-active={active || undefined}
			className={cn(buttonVariants({ variant, size, className }))}
			disabled={disabled || loading}
			{...props}
		>
			{loading ? (
				<>
					<SubmitStateIcon state="loading" />
					{!isIconVariant && children && <span className="opacity-70">{children}</span>}
				</>
			) : (
				<>
					{status === "success" || status === "error" ? <SubmitStateIcon state={status} /> : icon}
					{children}
				</>
			)}
		</ButtonPrimitive>
	);
});

export { Button, buttonVariants };
