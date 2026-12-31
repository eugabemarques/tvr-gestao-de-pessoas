/**
 * Movimento do sistema, num lugar só: tudo usa a mesma "mola" da Apple (duração + ricochete), sem curvas
 * soltas por tela. As durações e curvas vão para o CSS em --mola/--tm (suave) e --viva/--tv (com leve ricochete).
 * Respeita "reduzir movimento" do computador. O movimento é só visual: nenhuma tela depende dele para funcionar.
 */
import { flushSync } from "react-dom";

/** Curva linear() de uma mola; `ricochete` 0 = chega sem passar do ponto. Duração percebida, em ms. */
export function mola(percebida: number, ricochete = 0): { duration: number; easing: string } {
  const z = 1 - ricochete, fim = ricochete ? 7.2 / z : 8.6; // w·t em que a mola já parou
  const x = (wt: number) => {
    if (!ricochete) return 1 - (1 + wt) * Math.exp(-wt);
    const a = Math.sqrt(1 - z * z);
    return 1 - Math.exp(-z * wt) * (Math.cos(a * wt) + (z / a) * Math.sin(a * wt));
  };
  const n = 36, p = Array.from({ length: n + 1 }, (_, i) => (i === n ? 1 : +x((fim * i) / n).toFixed(4)));
  return { duration: Math.round((percebida * fim) / (2 * Math.PI)), easing: "linear(" + p.join(",") + ")" };
}
const SUAVE = mola(360), VIVA = mola(330, 0.16), SAIDA = { duration: 190, easing: "cubic-bezier(.4,0,.7,.2)" };

const ligado = () => document.documentElement.classList.contains("ref") && !matchMedia("(prefers-reduced-motion:reduce)").matches;

/* ---------- janelas ---------- */
let clique: { x: number; y: number; t: number } | null = null;
/** A janela cresce a partir de onde a pessoa clicou. */
function origem(d: HTMLElement) {
  const r = d.getBoundingClientRect(), c = clique && performance.now() - clique.t < 900 ? clique : null;
  d.style.transformOrigin = c && r.width ? c.x - r.left + "px " + (c.y - r.top) + "px" : "";
}
/** Copia a janela no instante em que ela fecha e faz a cópia sumir suavemente; a janela de verdade já fechou. */
export function sairJanela(d: HTMLDialogElement | null) {
  if (!d || !d.open || !ligado() || !("popover" in d)) return;
  const r = d.getBoundingClientRect();
  if (!r.width) return;
  const c = d.cloneNode(true) as HTMLDialogElement;
  c.removeAttribute("open");
  c.removeAttribute("aria-labelledby");
  c.classList.add("mv-sai");
  c.inert = true;
  c.setAttribute("aria-hidden", "true");
  c.popover = "manual";
  const campos = "input,select,textarea", de = d.querySelectorAll<HTMLInputElement>(campos);
  c.querySelectorAll<HTMLInputElement>(campos).forEach((x, i) => {
    x.removeAttribute("name");
    x.autofocus = false;
    if (x.type !== "file") x.value = de[i].value;
    if (x.type === "checkbox") x.checked = de[i].checked;
  });
  Object.assign(c.style, { position: "fixed", inset: "auto", left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px", maxWidth: "none", maxHeight: "none", margin: "0" });
  document.body.append(c);
  c.showPopover();
  c.scrollTop = d.scrollTop;
  setTimeout(() => c.remove(), SAIDA.duration + 40);
}

/* ---------- troca de tela ---------- */
export function entrarTela() {
  if (!ligado()) return;
  const l = [...document.querySelectorAll<HTMLElement>("main>*:not(header):not(dialog)")].filter((e) => e.offsetHeight);
  l.forEach((e, i) => e.animate([{ opacity: 0, translate: "0 14px" }, { opacity: 1, translate: "0 0" }], { ...SUAVE, delay: Math.min(i, 4) * 35, fill: "backwards" }));
  document.querySelector("header h1")?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: "ease-out" });
}

/** Troca de aparência (claro e escuro) com as duas telas se fundindo. */
export function fundir(mudar: () => void) {
  if (ligado() && document.startViewTransition) document.startViewTransition(() => flushSync(mudar));
  else mudar();
}

/* ---------- alternadores: o destaque desliza até a opção escolhida ---------- */
const GRUPO = ".r-ab,#side .tabs";
const destaques = new Map<Element, { g: HTMLElement; b: HTMLElement; a: Animation }>();
const ativo = (b: Element) => b.getAttribute("aria-pressed") === "true" || b.getAttribute("aria-selected") === "true" || b.hasAttribute("aria-current");

function deslizar(grupo: HTMLElement, de: HTMLElement, para: HTMLElement) {
  const antes = destaques.get(grupo), rg = grupo.getBoundingClientRect(), r0 = (antes?.g ?? de).getBoundingClientRect(), r1 = para.getBoundingClientRect();
  if (antes) {
    antes.a.cancel();
    antes.g.remove();
    delete antes.b.dataset.mv;
  }
  if (!r0.width || !r1.width) return;
  const s = getComputedStyle(para), g = document.createElement("span");
  g.className = "mv-p";
  g.setAttribute("aria-hidden", "true");
  Object.assign(g.style, { background: s.background, boxShadow: s.boxShadow, borderRadius: s.borderRadius });
  const em = (r: DOMRect) => ({ left: r.left - rg.left - grupo.clientLeft + grupo.scrollLeft + "px", top: r.top - rg.top - grupo.clientTop + grupo.scrollTop + "px", width: r.width + "px", height: r.height + "px" });
  Object.assign(g.style, em(r1));
  para.dataset.mv = "";
  grupo.append(g);
  const a = g.animate([em(r0), em(r1)], VIVA);
  destaques.set(grupo, { g, b: para, a });
  a.onfinish = () => {
    g.remove();
    delete para.dataset.mv;
    destaques.delete(grupo);
  };
}
/** O conteúdo que depende do alternador entra junto. */
function conteudo(grupo: HTMLElement) {
  const c = grupo.closest(".e-topo") ? [".k", ".k-2,.e-hist"] : grupo.closest(".k") ? [".k", ".k-rol,.e-rol"] : grupo.closest(".r-mov") ? [".r-mov", "[role=tabpanel]"] : grupo.closest(".c-dlg") ? [".c-dlg", ".f-g"] : grupo.closest("#comunicados") ? ["#comunicados", ".m-av"] : null;
  if (c) grupo.closest(c[0])!.querySelectorAll<HTMLElement>(c[1]).forEach((e) => e.animate([{ opacity: 0, translate: "0 8px" }, { opacity: 1, translate: "0 0" }], mola(300)));
}

/* ---------- painéis que entram e saem ao lado ou sobre o menu ---------- */
const SAEM = ".k-r,.ctlpop,.mapap";
const medidas = new WeakMap<Element, DOMRect>();
const medir = () => document.querySelectorAll(SAEM + ",.k-l,dialog[open]").forEach((e) => medidas.set(e, e.getBoundingClientRect()));

function sairPainel(e: HTMLElement, pai: HTMLElement) {
  const r = medidas.get(e);
  if (!r || !r.width || !pai.isConnected || !pai.offsetWidth) return;
  const c = e.cloneNode(true) as HTMLElement, lado = e.matches(".k-r");
  c.inert = true;
  c.setAttribute("aria-hidden", "true");
  c.removeAttribute("id");
  Object.assign(c.style, { position: "absolute", inset: "auto", left: "0", top: "0", width: r.width + "px", height: r.height + "px", margin: "0", animation: "none", pointerEvents: "none", zIndex: "3" });
  pai.append(c);
  const o = c.getBoundingClientRect();
  Object.assign(c.style, { left: r.left - o.left + "px", top: r.top - o.top + "px", transformOrigin: "50% 100%" });
  c.animate([{ opacity: 1 }, lado ? { opacity: 0, translate: "28px 0" } : { opacity: 0, scale: 0.95 }], { ...SAIDA, fill: "forwards" }).onfinish = () => c.remove();
}
/** A lista ao lado estica ou encolhe até a nova largura, em vez de pular. */
function ajustarLista(pai: Element) {
  const l = pai.querySelector<HTMLElement>(":scope>.k-l"), r = l && medidas.get(l);
  if (!l || !r?.width) return;
  const d = l.getBoundingClientRect().width - r.width;
  if (Math.abs(d) > 2) l.animate([{ marginRight: d + "px" }, { marginRight: "0px" }], SUAVE);
}

export function iniciarMovimento(): () => void {
  const raiz = document.documentElement.style;
  raiz.setProperty("--mola", SUAVE.easing);
  raiz.setProperty("--tm", SUAVE.duration + "ms");
  raiz.setProperty("--viva", VIVA.easing);
  raiz.setProperty("--tv", VIVA.duration + "ms");
  const aoClicar = (e: Event) => {
    if (e instanceof PointerEvent && e.type === "pointerdown") clique = { x: e.clientX, y: e.clientY, t: performance.now() };
    // pelo teclado, a origem é o botão em foco
    else if (e instanceof KeyboardEvent) {
      const r = document.activeElement?.getBoundingClientRect();
      clique = r && document.activeElement !== document.body ? { x: r.left + r.width / 2, y: r.top + r.height / 2, t: performance.now() } : null;
    }
    medir();
  };
  const evs = ["pointerdown", "click", "keydown"] as const;
  evs.forEach((t) => addEventListener(t, aoClicar, true));
  const ob = new MutationObserver((ms) => {
    if (!ligado()) return;
    const saiu = new Map<HTMLElement, HTMLElement>(), grupos = new Map<HTMLElement, HTMLElement[]>(), entrou = new Set<Element>();
    for (const m of ms) {
      const alvo = m.target as HTMLElement;
      if (m.type === "childList") {
        m.removedNodes.forEach((n) => n instanceof HTMLElement && !n.inert && n.matches(SAEM) && saiu.set(n, alvo));
        m.addedNodes.forEach((n) => n instanceof HTMLElement && !n.inert && n.matches(".k-r") && entrou.add(alvo));
      } else if (m.attributeName === "open") {
        if (alvo instanceof HTMLDialogElement && alvo.open) origem(alvo);
      } else {
        const g = alvo.closest<HTMLElement>(GRUPO);
        if (g) grupos.set(g, [...(grupos.get(g) || []), alvo]);
      }
    }
    grupos.forEach((l, g) => {
      const para = l.find(ativo), de = l.find((b) => !ativo(b));
      if (!para || !de) return;
      deslizar(g, de, para);
      if (g.matches(".r-ab")) conteudo(g);
      // a janela estica ou encolhe até a altura do conteúdo novo
      const d = g.closest("dialog"), h0 = d && medidas.get(d)?.height;
      if (d && h0) {
        const h1 = d.getBoundingClientRect().height;
        if (Math.abs(h1 - h0) > 2) d.animate([{ height: h0 + "px" }, { height: h1 + "px" }], SUAVE);
      }
    });
    saiu.forEach((pai, e) => { if (!entrou.has(pai)) { sairPainel(e, pai); ajustarLista(pai); } });
    entrou.forEach((pai) => { if (![...saiu.values()].includes(pai as HTMLElement)) ajustarLista(pai); });
  });
  ob.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["open", "aria-pressed", "aria-selected", "aria-current"] });
  return () => {
    ob.disconnect();
    evs.forEach((t) => removeEventListener(t, aoClicar, true));
  };
}
