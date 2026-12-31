if (!customElements.get("fra-betriebsrichtung-card")) {
  customElements.define("fra-betriebsrichtung-card", FraBetriebsrichtungCard);
  customElements.define(
    "fra-betriebsrichtung-card-editor",
    FraBetriebsrichtungCardEditor,
  );
}

window.customCards = window.customCards || [];
if (
  !window.customCards.some((card) => card.type === "fra-betriebsrichtung-card")
) {
  window.customCards.push({
    type: "fra-betriebsrichtung-card",
    name: "FRA Betriebsrichtung",
    description:
      "Operating direction and aircraft noise forecast for Frankfurt Airport.",
    documentationURL: "https://github.com/Orishas/fra_betriebsrichtung",
  });
}

console.info(
  `%c FRA-BETRIEBSRICHTUNG-CARD %c ${CARD_VERSION} `,
  "color: white; background: #3f51b5; font-weight: 700;",
  "color: #3f51b5; background: white; font-weight: 700;",
);
