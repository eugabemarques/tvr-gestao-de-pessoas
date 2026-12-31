/** Personalizar o Painel: cada pessoa escolhe a ordem dos indicadores e dos blocos, e o que quer ver. */
import { mola } from "../movimento";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";

export interface Arranjo {
  blocos: string[];
  inds: string[];
  ocultos: string[];
}
export type Lista = "blocos" | "inds";
export const PADRAO: Arranjo = {
  blocos: ["ind", "mov", "ven", "urg", "nomes"],
  inds: ["bordo", "folga", "transl", "venc"],
  ocultos: [],
};
const CHAVE = "toveri-painel";

/** Arranjo salvo: ignora o que não existe mais e põe no fim o que for novo no sistema. */
const conferir = (a: Partial<Arranjo> | null): Arranjo => {
  const lista = (k: Lista) => {
    const l = (Array.isArray(a?.[k]) ? a[k] : []).filter((x, i, t) => PADRAO[k].includes(x) && t.indexOf(x) === i);
    return [...l, ...PADRAO[k].filter((x) => !l.includes(x))];
  };
  const todos = [...PADRAO.blocos, ...PADRAO.inds];
  return { blocos: lista("blocos"), inds: lista("inds"), ocultos: (Array.isArray(a?.ocultos) ? a.ocultos : []).filter((x) => todos.includes(x)) };
};
export const lerArranjo = (): Arranjo => {
  try {
    return conferir(JSON.parse(localStorage.getItem(CHAVE) || "null"));
  } catch {
    return conferir(null);
  }
};
export const salvarArranjo = (a: Arranjo): boolean => {
  try {
    localStorage.setItem(CHAVE, JSON.stringify(a));
    return true;
  } catch {
    return false;
  }
};

/** Colunas de cada bloco numa grade de 3: a linha que sobra incompleta é preenchida pelo último bloco dela. */
export function larguras(ids: string[], ideal: Record<string, number>): Record<string, number> {
  const r: Record<string, number> = {};
  let soma = 0, ult = "";
  ids.forEach((id) => {
    const n = ideal[id] || 1;
    if (soma + n > 3) {
      r[ult] += 3 - soma;
      soma = 0;
    }
    r[id] = n;
    soma = (soma + n) % 3;
    ult = id;
  });
  if (soma) r[ult] += 3 - soma;
  return r;
}

interface Arraste {
  lista: Lista;
  id: string;
  nome: string;
  x: number;
  y: number;
}

/** Arrastar com mouse ou dedo. A troca acontece ao entrar em outro bloco, e os demais deslizam para o novo lugar. */
export function useOrdenar(raiz: RefObject<HTMLDivElement | null>, arr: Arranjo, mudar: (f: (a: Arranjo) => Arranjo) => void, ativo: boolean) {
  const [ar, setAr] = useState<Arraste | null>(null);
  const pos = useRef(new Map<string, DOMRect>());
  const foco = useRef<string | null>(null);

  const medir = useCallback(() => {
    const m = new Map<string, DOMRect>();
    raiz.current?.querySelectorAll<HTMLElement>("[data-ord]").forEach((e) => {
      const r = e.getBoundingClientRect();
      m.set(e.dataset.ord!, new DOMRect(r.x + scrollX, r.y + scrollY, r.width, r.height));
    });
    return m;
  }, [raiz]);

  useLayoutEffect(() => {
    if (!ativo) {
      pos.current = new Map();
      return;
    }
    const antes = pos.current, agora = medir();
    pos.current = agora;
    if (!matchMedia("(prefers-reduced-motion:reduce)").matches)
      raiz.current?.querySelectorAll<HTMLElement>("[data-ord]").forEach((e) => {
        const a = antes.get(e.dataset.ord!), b = agora.get(e.dataset.ord!);
        if (!a || !b) return;
        const dx = a.x - b.x, dy = a.y - b.y;
        if (Math.abs(dx) + Math.abs(dy) > 1) e.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: "none" }], mola(360));
      });
    if (foco.current) {
      const b = raiz.current?.querySelector<HTMLButtonElement>(foco.current);
      (b?.disabled ? b.parentElement?.querySelector<HTMLButtonElement>("button:not(:disabled)") : b)?.focus();
      foco.current = null;
    }
  }, [arr, ativo, medir, raiz]);

  const por = useCallback((lista: Lista, id: string, alvo: string) => mudar((a) => {
    const l = a[lista].slice(), i = l.indexOf(id), j = l.indexOf(alvo);
    if (i < 0 || j < 0 || i === j) return a;
    l.splice(i, 1);
    l.splice(j, 0, id);
    return { ...a, [lista]: l };
  }), [mudar]);

  const idAr = ar?.id, listaAr = ar?.lista;
  useEffect(() => {
    if (!idAr || !listaAr) return;
    let x = -1, y = -1, ultimo = idAr, vivo = true;
    const passo = () => {
      if (!vivo) return;
      if (y >= 0) {
        // perto da borda, a página rola sozinha
        if (y < 70) scrollBy(0, -10);
        else if (y > innerHeight - 70) scrollBy(0, 10);
        const e = document.elementFromPoint(x, y)?.closest<HTMLElement>(`[data-lista="${listaAr}"]`);
        const alvo = e?.dataset.ord || "";
        if (!alvo || alvo === idAr) ultimo = "";
        else if (alvo !== ultimo) {
          ultimo = alvo;
          por(listaAr, idAr, alvo);
        }
      }
      requestAnimationFrame(passo);
    };
    const mover = (e: PointerEvent) => {
      x = e.clientX;
      y = e.clientY;
      setAr((a) => a && { ...a, x, y });
    };
    const soltar = () => setAr(null);
    addEventListener("pointermove", mover);
    addEventListener("pointerup", soltar);
    addEventListener("pointercancel", soltar);
    const q = requestAnimationFrame(passo);
    return () => {
      vivo = false;
      cancelAnimationFrame(q);
      removeEventListener("pointermove", mover);
      removeEventListener("pointerup", soltar);
      removeEventListener("pointercancel", soltar);
    };
  }, [idAr, listaAr, por]);

  /** Barra de cada item no modo de edição: alça, setas e ocultar. */
  const barra = (lista: Lista, id: string, nome: string, visiveis: string[]): ReactNode => {
    const i = visiveis.indexOf(id);
    const seta = (d: -1 | 1) => (
      <button type="button" data-m={id + d} disabled={!visiveis[i + d]} aria-label={(d < 0 ? "Mover para antes: " : "Mover para depois: ") + nome} onPointerDown={(e) => e.stopPropagation()}
        onClick={() => { foco.current = `[data-m="${id + d}"]`; por(lista, id, visiveis[i + d]); }}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={d < 0 ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"} /></svg>
      </button>
    );
    return (
      <div className="p-bar" onPointerDown={(e) => { if (e.button) return; e.preventDefault(); setAr({ lista, id, nome, x: e.clientX, y: e.clientY }); }}>
        <svg className="p-al" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" /></svg>
        <b>{nome}</b>
        {seta(-1)}{seta(1)}
        <button type="button" aria-label={"Ocultar: " + nome} onPointerDown={(e) => e.stopPropagation()} onClick={() => mudar((a) => ({ ...a, ocultos: [...a.ocultos, id] }))}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      </div>
    );
  };
  const fantasma = ar ? <div className="p-fan" style={{ left: ar.x, top: ar.y }}>{ar.nome}</div> : null;
  return { barra, fantasma, arrastando: ar?.id ?? null };
}
