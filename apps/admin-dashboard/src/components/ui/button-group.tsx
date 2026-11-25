import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

const buttonGroupVariants = cva(
  "inline-flex items-center justify-start rounded-control font-['flat-jooza']",
  {
    variants: {
      orientation: {
        horizontal: "flex-row",
        vertical: "flex-col",
      },
      variant: {
        default: "border border-[#C5CED9] bg-white shadow-2xs divide-x divide-x-reverse divide-[#C5CED9] overflow-hidden",
        pills: "bg-[#F1F4F7] p-1 gap-1 border border-[#C5CED9]",
        ghost: "gap-1",
      },
    },
    defaultVariants: {
      orientation: "horizontal",
      variant: "default",
    },
  }
)

export interface ButtonGroupProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof buttonGroupVariants> {}

export function ButtonGroup({
  className,
  orientation = "horizontal",
  variant = "default",
  ...props
}: ButtonGroupProps) {
  return (
    <div
      role="group"
      data-orientation={orientation}
      className={cn(buttonGroupVariants({ orientation, variant }), className)}
      {...props}
    />
  )
}

export function ButtonGroupSeparator({
  className,
  orientation = "vertical",
  ...props
}: React.HTMLAttributes<HTMLDivElement> & { orientation?: "horizontal" | "vertical" }) {
  return (
    <div
      role="separator"
      className={cn(
        "bg-[#C5CED9] shrink-0",
        orientation === "vertical" ? "w-[1px] h-4 self-center mx-1" : "h-[1px] w-full self-center my-1",
        className
      )}
      {...props}
    />
  )
}

export interface ButtonGroupTextProps extends React.HTMLAttributes<HTMLDivElement> {
  render?: React.ReactElement<{ className?: string; children?: React.ReactNode }>
}

export function ButtonGroupText({
  className,
  render,
  children,
  ...props
}: ButtonGroupTextProps) {
  if (render && React.isValidElement(render)) {
    return React.cloneElement(render, {
      className: cn(
        "px-3 py-1.5 text-xs font-bold text-[#526174] flex items-center select-none bg-[#F1F4F7] border-l border-[#C5CED9]",
        render.props.className
      ),
      children: children || render.props.children,
    })
  }

  return (
    <div
      className={cn(
        "px-3 py-1.5 text-xs font-bold text-[#526174] flex items-center select-none bg-[#F1F4F7] border-l border-[#C5CED9]",
        className
      )}
      {...props}
    >
      {children}
    </div>
  )
}
