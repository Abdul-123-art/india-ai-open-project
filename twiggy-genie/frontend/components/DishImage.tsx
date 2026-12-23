import { useEffect, useState } from "react";
import { Utensils } from "lucide-react";

const IMAGE_MAP: Record<string, string> = {
  hero: "/frontend/assets/images/hero_indian_feast_1797856666216.jpg",
  south_indian: "/frontend/assets/images/dish_south_indian_1797856665683.jpg",
  north_indian: "/frontend/assets/images/dish_north_indian_1797856666440.jpg",
  biryani: "/frontend/assets/images/dish_biryani_1797856664537.jpg",
  chaat: "/frontend/assets/images/dish_street_chaat_1797856665899.jpg",
  asian: "/frontend/assets/images/dish_asian_wok_1797856667256.jpg",
};

interface DishImageProps {
  category: string;
  alt: string;
  className?: string;
  priority?: boolean;
}

export function DishImage({ category, alt, className = "", priority = false }: DishImageProps) {
  const [failed, setFailed] = useState(false);
  const src = IMAGE_MAP[category] ?? IMAGE_MAP.north_indian;

  useEffect(() => {
    setFailed(false);
  }, [category]);

  if (failed) {
    return (
      <div
        className={`flex items-center justify-center bg-[#EFEFEA] text-[#787B80] ${className}`}
        aria-label={alt}
      >
        <div className="flex flex-col items-center gap-1.5 text-xs">
          <Utensils className="h-5 w-5" />
          <span className="max-w-[120px] truncate">{alt}</span>
        </div>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading={priority ? "eager" : "lazy"}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover ${className}`}
    />
  );
}
