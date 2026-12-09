export interface BoardTheme {
  id: string;
  name: string;
  light: string;
  dark: string;
  /** Destaque do último lance (cor translúcida). */
  lastMove: string;
  /** Pontinhos/anéis de lances possíveis. */
  legal: string;
  /** Cor padrão das setas (botão direito sem modificador). */
  arrow: string;
}

export const THEMES: BoardTheme[] = [
  { id: "green", name: "Verde", light: "#EEEED2", dark: "#769656", lastMove: "rgba(255, 255, 51, 0.5)", legal: "rgba(0, 0, 0, 0.14)", arrow: "#15781B" },
  { id: "brown", name: "Madeira", light: "#F0D9B5", dark: "#B58863", lastMove: "rgba(205, 210, 106, 0.75)", legal: "rgba(0, 0, 0, 0.16)", arrow: "#15781B" },
  { id: "blue", name: "Azul", light: "#DEE3E6", dark: "#8CA2AD", lastMove: "rgba(155, 199, 0, 0.45)", legal: "rgba(0, 0, 0, 0.14)", arrow: "#15781B" },
  { id: "purple", name: "Roxo", light: "#EFEFEF", dark: "#8877B7", lastMove: "rgba(255, 255, 51, 0.45)", legal: "rgba(0, 0, 0, 0.14)", arrow: "#15781B" },
  { id: "marble", name: "Mármore", light: "#DCDCDC", dark: "#ABABAB", lastMove: "rgba(255, 255, 51, 0.5)", legal: "rgba(0, 0, 0, 0.16)", arrow: "#15781B" },
  { id: "red", name: "Vermelho", light: "#F5DBC3", dark: "#BB5746", lastMove: "rgba(255, 255, 51, 0.45)", legal: "rgba(0, 0, 0, 0.16)", arrow: "#15781B" },
  { id: "sand", name: "Areia", light: "#F3E7CF", dark: "#C9A876", lastMove: "rgba(155, 199, 0, 0.45)", legal: "rgba(0, 0, 0, 0.15)", arrow: "#15781B" },
  { id: "walnut", name: "Nogueira", light: "#E6CDA8", dark: "#7B4B2A", lastMove: "rgba(255, 230, 80, 0.5)", legal: "rgba(0, 0, 0, 0.18)", arrow: "#15781B" },
  { id: "ocean", name: "Oceano", light: "#D6EAF8", dark: "#3F7CAC", lastMove: "rgba(255, 236, 90, 0.55)", legal: "rgba(0, 0, 0, 0.16)", arrow: "#15781B" },
  { id: "ice", name: "Gelo", light: "#EEF5FA", dark: "#A7C4D9", lastMove: "rgba(120, 200, 255, 0.5)", legal: "rgba(0, 0, 0, 0.14)", arrow: "#15781B" },
  { id: "emerald", name: "Esmeralda", light: "#E8F5E9", dark: "#2E8B57", lastMove: "rgba(255, 255, 51, 0.5)", legal: "rgba(0, 0, 0, 0.15)", arrow: "#003088" },
  { id: "cherry", name: "Cereja", light: "#F8E1E7", dark: "#C0587E", lastMove: "rgba(255, 230, 80, 0.5)", legal: "rgba(0, 0, 0, 0.15)", arrow: "#15781B" },
  { id: "orange", name: "Laranja", light: "#FCE4C4", dark: "#D98A3A", lastMove: "rgba(155, 199, 0, 0.5)", legal: "rgba(0, 0, 0, 0.15)", arrow: "#15781B" },
  { id: "night", name: "Noite", light: "#9EA6B0", dark: "#4B5563", lastMove: "rgba(255, 214, 80, 0.45)", legal: "rgba(0, 0, 0, 0.22)", arrow: "#15781B" },
];

export const DEFAULT_THEME = THEMES[0];

/** Cores das setas por modificador (botão direito). */
export const ARROW_MODIFIER_COLORS = {
  shift: "#882020",
  ctrl: "#003088",
  alt: "#E68F00",
};
