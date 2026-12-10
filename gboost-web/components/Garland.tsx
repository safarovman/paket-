/** Yangi yil gulchambari — sarlavha ostida yonib-o'chadigan chiroqlar */
const COLORS = ["#FF4D6A", "#FFC83D", "#2BD67B", "#3D8BFF", "#A08BFF"];
export default function Garland() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-x-0 -bottom-[7px] h-4 overflow-hidden">
      <svg className="absolute inset-x-0 top-0 w-full h-3" preserveAspectRatio="none" viewBox="0 0 100 10">
        <path d="M0 1 Q 2.5 7 5 1 T 10 1 T 15 1 T 20 1 T 25 1 T 30 1 T 35 1 T 40 1 T 45 1 T 50 1 T 55 1 T 60 1 T 65 1 T 70 1 T 75 1 T 80 1 T 85 1 T 90 1 T 95 1 T 100 1" fill="none" stroke="#2a3a2a" strokeWidth=".5" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="absolute inset-x-0 top-0 flex justify-around">
        {Array.from({ length: 40 }, (_, i) => (
          <span key={i} className={`garland-bulb ${i >= 28 ? "hidden lg:block" : i >= 16 ? "hidden sm:block" : ""}`}
            style={{ background: COLORS[i % COLORS.length], color: COLORS[i % COLORS.length], animationDelay: `${(i % 5) * 0.35}s` }} />
        ))}
      </div>
    </div>
  );
}
