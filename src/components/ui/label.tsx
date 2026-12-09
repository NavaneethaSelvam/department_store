import * as React from "react";
import { cn } from "@/utils/cn";

export interface LabelProps extends React.LabelHTMLAttributes<HTMLLabelElement> {
  requiredMark?: boolean;
}

export const Label = React.forwardRef<HTMLLabelElement, LabelProps>(
  ({ className, children, requiredMark, ...rest }, ref) => (
    <label
      ref={ref}
      className={cn("inline-block text-[15px] font-medium leading-snug text-foreground", className)}
      {...rest}
    >
      {children}
      {requiredMark && (
        <span className="ml-1 text-base font-bold text-destructive" aria-hidden="true">
          *
        </span>
      )}
    </label>
  )
);
Label.displayName = "Label";
