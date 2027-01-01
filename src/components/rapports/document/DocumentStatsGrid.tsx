type Stat = { label: string; valeur: string };

type DocumentStatsGridProps = {
  stats: Stat[];
};

// Grille de chiffres façon document imprimé, avec une trame de séparateurs fins :
// deux colonnes sur téléphone, trois ensuite ; la dernière ligne s'étire.
export default function DocumentStatsGrid({ stats }: DocumentStatsGridProps) {
  return (
    <div className="mb-[28px] flex flex-wrap gap-px border border-[#e2e2e2] bg-[#e2e2e2]">
      {stats.map((stat) => (
        <div key={stat.label} className="min-w-[45%] flex-1 bg-white px-4 py-[18px] sm:min-w-[30%] sm:px-5">
          <div className="mb-[6px] text-[10px] tracking-[0.06em] text-[#999] uppercase">
            {stat.label}
          </div>
          <div className="font-jetbrains text-[17px] font-bold text-[#1a1a1a] sm:text-[19px]">{stat.valeur}</div>
        </div>
      ))}
    </div>
  );
}
