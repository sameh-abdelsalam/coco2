// Site logo: the platform name, the same wordmark as the dashboard sidebar (PlatformBrand).
import { BrandName } from "./BrandName";

export function Logo({ light = false }: { light?: boolean }) {
  return (
    <span className="text-2xl leading-none">
      <BrandName light={light} />
    </span>
  );
}
