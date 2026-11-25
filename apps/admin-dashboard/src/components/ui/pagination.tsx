import * as React from "react"
import { ChevronLeft, ChevronRight, MoreHorizontal } from "lucide-react"
import { cn } from "cn"
import { buttonVariants } from "@/components/ui/button"

function Pagination({ className, ...props }: React.ComponentProps<"nav">) {
  return (
    <nav
      role="navigation"
      aria-label="التنقل بين الصفحات"
      data-slot="pagination"
      className={cn("mx-auto flex w-full justify-center font-['flat-jooza']", className)}
      {...props}
    />
  )
}

function PaginationContent({
  className,
  ...props
}: React.ComponentProps<"ul">) {
  return (
    <ul
      data-slot="pagination-content"
      className={cn("flex flex-row items-center gap-1.5", className)}
      {...props}
    />
  )
}

function PaginationItem({ className, ...props }: React.ComponentProps<"li">) {
  return <li data-slot="pagination-item" className={cn("", className)} {...props} />
}

type PaginationLinkProps = {
  isActive?: boolean
} & {
  size?: "default" | "sm" | "lg" | "icon" | "icon-xs" | "icon-sm" | "icon-lg"
} & React.ComponentProps<"a">

function PaginationLink({
  className,
  isActive,
  size = "icon-sm",
  ...props
}: PaginationLinkProps) {
  return (
    <a
      aria-current={isActive ? "page" : undefined}
      data-slot="pagination-link"
      data-active={isActive}
      className={cn(
        buttonVariants({
          variant: isActive ? "default" : "outline",
          size: size as "default" | "sm" | "lg" | "icon",
        }),
        isActive
          ? "bg-[#00A844] text-white hover:bg-[#008F3A] border-[#00A844] font-bold shadow-xs cursor-default"
          : "border-[#C5CED9] bg-white text-[#17212F] hover:bg-[#F1F4F7] hover:text-[#17212F] cursor-pointer",
        "rounded-control text-xs font-['flat-jooza'] select-none transition-colors",
        className
      )}
      {...props}
    />
  )
}

function PaginationPrevious({
  className,
  text = "السابق",
  ...props
}: React.ComponentProps<typeof PaginationLink> & { text?: string }) {
  return (
    <PaginationLink
      aria-label="الانتقال إلى الصفحة السابقة"
      size="default"
      className={cn("gap-1.5 px-3 py-1.5 h-8 font-bold", className)}
      {...props}
    >
      {/* In Arabic RTL, Previous (السابق) points right */}
      <ChevronRight className="size-3.5" />
      <span>{text}</span>
    </PaginationLink>
  )
}

function PaginationNext({
  className,
  text = "التالي",
  ...props
}: React.ComponentProps<typeof PaginationLink> & { text?: string }) {
  return (
    <PaginationLink
      aria-label="الانتقال إلى الصفحة التالية"
      size="default"
      className={cn("gap-1.5 px-3 py-1.5 h-8 font-bold", className)}
      {...props}
    >
      <span>{text}</span>
      {/* In Arabic RTL, Next (التالي) points left */}
      <ChevronLeft className="size-3.5" />
    </PaginationLink>
  )
}

function PaginationEllipsis({
  className,
  ...props
}: React.ComponentProps<"span">) {
  return (
    <span
      aria-hidden
      data-slot="pagination-ellipsis"
      className={cn("flex size-8 items-center justify-center text-[#526174]", className)}
      {...props}
    >
      <MoreHorizontal className="size-3.5" />
      <span className="sr-only">المزيد من الصفحات</span>
    </span>
  )
}

export {
  Pagination,
  PaginationContent,
  PaginationLink,
  PaginationItem,
  PaginationPrevious,
  PaginationNext,
  PaginationEllipsis,
}
