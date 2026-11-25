import * as React from "react"
import { ChevronDown } from "lucide-react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

const nativeSelectVariants = cva(
  "w-full appearance-none rounded-control text-xs font-bold text-[#17212F] transition-colors focus:outline-none disabled:pointer-events-none disabled:opacity-50 cursor-pointer text-center select-none font-['flat-jooza']",
  {
    variants: {
      variant: {
        default:
          "border border-[#C5CED9] bg-white hover:border-[#AAB6C5] focus:border-[#00A844] shadow-2xs",
        ghost:
          "border-0 bg-transparent shadow-none hover:bg-[#F1F4F7] focus:ring-0",
      },
      size: {
        default: "h-8 pr-2.5 pl-7",
        sm: "h-7 pr-2 pl-6 text-[11px]",
        lg: "h-9 pr-3 pl-8 text-sm",
      },
    },
    defaultVariants: {
      variant: "ghost",
      size: "default",
    },
  }
)

export interface NativeSelectProps
  extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, "size">,
    VariantProps<typeof nativeSelectVariants> {
  wrapperClassName?: string
}

export function NativeSelect({
  className,
  wrapperClassName,
  variant,
  size,
  children,
  ...props
}: NativeSelectProps) {
  return (
    <div
      data-slot="native-select-wrapper"
      className={cn(
        "group/native-select relative flex items-center w-full min-w-0 font-['flat-jooza']",
        wrapperClassName
      )}
    >
      <select
        data-slot="native-select"
        className={cn(nativeSelectVariants({ variant, size }), className)}
        {...props}
      >
        {children}
      </select>
      <ChevronDown
        data-slot="native-select-icon"
        className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 size-3.5 text-[#68778A] group-hover/native-select:text-[#17212F] transition-colors select-none"
        aria-hidden="true"
      />
    </div>
  )
}

export interface NativeSelectOptionProps
  extends React.OptionHTMLAttributes<HTMLOptionElement> {}

export function NativeSelectOption({
  className,
  children,
  ...props
}: NativeSelectOptionProps) {
  return (
    <option
      data-slot="native-select-option"
      className={cn(
        "bg-white text-[#17212F] text-xs font-bold py-1.5 px-3 font-['flat-jooza'] hover:bg-[#E5F5EB]",
        className
      )}
      {...props}
    >
      {children}
    </option>
  )
}

export interface NativeSelectOptGroupProps
  extends React.OptgroupHTMLAttributes<HTMLOptGroupElement> {}

export function NativeSelectOptGroup({
  className,
  children,
  ...props
}: NativeSelectOptGroupProps) {
  return (
    <optgroup
      data-slot="native-select-optgroup"
      className={cn(
        "bg-[#F1F4F7] text-[#526174] font-bold text-xs py-1 px-2 font-['flat-jooza']",
        className
      )}
      {...props}
    >
      {children}
    </optgroup>
  )
}
