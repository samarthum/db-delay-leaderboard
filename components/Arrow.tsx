export function Arrow({ back = false, up = false }: { back?: boolean; up?: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      style={{
        display: "inline-block",
        width: "0.82em",
        height: "0.82em",
        verticalAlign: "-0.04em",
        transform: up ? "rotate(-90deg)" : back ? "rotate(180deg)" : undefined,
      }}
    >
      <path
        d="M2 12h18M13 5l7 7-7 7"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
    </svg>
  );
}

function Name({ name, arrow = false }: { name: string; arrow?: boolean }) {
  if (name.length <= 22)
    return (
      <span className="nobr">
        {name}
        {arrow ? (
          <>
            {" "}
            <Arrow />
          </>
        ) : null}
      </span>
    );
  const cut = name.lastIndexOf(" ");
  return (
    <>
      {name.slice(0, cut + 1)}
      <span className="nobr">
        {name.slice(cut + 1)}
        {arrow ? (
          <>
            {" "}
            <Arrow />
          </>
        ) : null}
      </span>
    </>
  );
}

export function RouteName({ from, to, word }: { from: string; to: string; word: string }) {
  return (
    <>
      <Name name={from} arrow /> <span className="visually-hidden">{word}</span> <Name name={to} />
    </>
  );
}
