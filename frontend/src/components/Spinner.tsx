interface Props {
  size?: "sm" | "md" | "lg";
  color?: "accent" | "violet" | "white";
}

const SIZE = { sm: "w-3.5 h-3.5", md: "w-5 h-5", lg: "w-6 h-6" };
const COLOR = {
  accent: "border-accent",
  violet: "border-violet-400",
  white:  "border-white",
};

export default function Spinner({ size = "md", color = "accent" }: Props) {
  return (
    <div
      className={`${SIZE[size]} ${COLOR[color]} border border-t-transparent rounded-full animate-spin flex-shrink-0`}
      aria-label="로딩 중"
    />
  );
}
