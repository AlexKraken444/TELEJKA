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

export function RegistrationAgreement({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label
      style={{
        display: "flex",
        alignItems: "flex-start",
        gap: 10,
        fontSize: 13,
        lineHeight: 1.55,
        margin: "12px 0",
        cursor: "pointer",
        textAlign: "left",
      }}
    >
      <input
        name="acceptedTerms"
        type="checkbox"
        required
        checked={checked}
        onChange={(e) => onChange(e.currentTarget.checked)}
        style={{
          appearance: "auto",
          WebkitAppearance: "checkbox",
          flex: "0 0 19px",
          width: 19,
          height: 19,
          minHeight: 0,
          margin: "2px 0",
          padding: 0,
          accentColor: "#547d30",
        }}
      />
      <span>
        Принимаю{" "}
        <a
          href="/register/legal#terms"
          target="_blank"
          rel="noopener noreferrer"
          style={{ color: "inherit", textDecoration: "underline" }}
        >
          пользовательское соглашение
        </a>{" "}
        и подтверждаю, что ознакомился с{" "}
        <a
          href="/register/legal#privacy"
          target="_blank"
          rel="noopener noreferrer"
          style={{ color: "inherit", textDecoration: "underline" }}
        >
          политикой конфиденциальности
        </a>
        .
      </span>
    </label>
  );
}
