export function LegalLinks() {
  return (
    <nav
      aria-label="Документы TELEJKA"
      style={{
        display: "flex",
        flexWrap: "wrap",
        gap: "6px 14px",
        margin: "14px 0",
        fontSize: 13,
        lineHeight: 1.55,
      }}
    >
      {Object.entries({
        terms: "Пользовательское соглашение",
        privacy: "Конфиденциальность",
        rules: "Правила и жалобы",
        contact: "Контакты",
      }).map(([id, title]) => (
        <a
          key={id}
          href={"/register/legal#" + id}
          target="_blank"
          rel="noopener noreferrer"
          style={{
            color: "inherit",
            textDecoration: "underline",
            textUnderlineOffset: 3,
          }}
        >
          {title}
        </a>
      ))}
    </nav>
  );
}
