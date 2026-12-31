/**
 * Aviso de fim de embarque (só Acesso total): 1 dia antes do último dia previsto a bordo, o RH diz se cada pessoa vai dobrar.
 * Fica aberto até alguém responder. A resposta fica em `resolved`, dividida entre todos os que têm Acesso total.
 * Com a dobra, o último dia muda e um aviso novo aparece no fim dela.
 */
import { adicionarDobra, erroCorrecao, etapasPeriodo, periodos, pessoa, type Etapas, type Periodo } from "./escala";
import { compararNomes } from "./texto";
import type { Estado, Pessoa } from "./tipos";

/** Embarques que terminaram há mais dias que isto não geram aviso (evita cobrar o histórico antigo). */
export const JANELA_CONCLUSAO = 15;

/** Quantos dias antes do último dia a bordo o aviso aparece. */
export const ANTECEDENCIA = 1;

/** Dia em que o aviso aparece: 1 dia antes do fim; se cair no sábado ou no domingo, na sexta anterior. */
export function diaDoAviso(ultimoBordo: number): number {
  const d = ultimoBordo - ANTECEDENCIA, s = (d + 4) % 7; // 0 = domingo, 6 = sábado
  return s === 6 ? d - 1 : s === 0 ? d - 2 : d;
}

export interface Conclusao {
  key: string;
  p: Pessoa;
  q: Periodo;
  e: Etapas;
  /** Já respondido: não vai dobrar. */
  res: boolean;
  /** Próximo embarque já registrado (ou null). */
  prox: number | null;
}
export interface GrupoConclusao {
  k: string;
  fim: number;
  boat: number | null;
  itens: Conclusao[];
}

const chave = (pid: number, ini: number, fim: number) => "fim|" + pid + "|" + ini + "|" + fim;

export function conclusoes(S: Estado, T: number): Conclusao[] {
  return S.people.filter((p) => !p.inativo).flatMap((p) => {
    const l = periodos(p, S.hist).sort((a, b) => a.ini - b.ini);
    return l.flatMap((q, i) => {
      const e = etapasPeriodo(q), key = chave(p.id, q.ini, e.ultimoBordo);
      // quem já embarcou de novo não tem mais o que decidir
      if (diaDoAviso(e.ultimoBordo) > T || T - e.ultimoBordo > JANELA_CONCLUSAO || (l[i + 1] && l[i + 1].ini <= T)) return [];
      return [{ key, p, q, e, res: (S.resolved || []).includes(key), prox: l[i + 1]?.ini ?? null }];
    });
  });
}

/** Junta quem termina no mesmo dia e no mesmo barco; os mais antigos primeiro. */
export function agruparConclusoes(l: Conclusao[]): GrupoConclusao[] {
  const m = new Map<string, GrupoConclusao>();
  l.forEach((x) => {
    const boat = x.q.boat ?? null, k = x.e.ultimoBordo + "|" + boat;
    if (!m.has(k)) m.set(k, { k, fim: x.e.ultimoBordo, boat, itens: [] });
    m.get(k)!.itens.push(x);
  });
  const r = [...m.values()].sort((a, b) => a.fim - b.fim);
  r.forEach((g) => g.itens.sort((a, b) => compararNomes(a.p.name, b.p.name)));
  return r;
}

export function erroDobraConclusao(S: Estado, x: Conclusao, n: number): string | null {
  if (!Number.isInteger(n) || n < 1 || n > 60) return "Informe de 1 a 60 dias de dobra.";
  const { q } = x;
  return erroCorrecao(S, x.p.id, q.ini, { ini: q.ini, dias: q.dias, dobra: q.dobra + n, boat: q.boat ?? null, ti: q.ti, tv: q.tv, sb: q.sb || 0 });
}

/** Registra a dobra no embarque que terminou (muda o estado recebido). */
export function dobrarConclusao(S: Estado, x: Conclusao, n: number, T: number): void {
  const p = pessoa(S, x.p.id);
  if (!p) return;
  if (p.embark === x.q.ini) {
    if (!adicionarDobra(S, p.id, n, T)) return;
  } else {
    const h = (S.hist || []).find((y) => y.pid === p.id && y.ini === x.q.ini);
    if (!h) return;
    h.dobra = (h.dobra || 0) + n;
  }
  // o novo fim já está dentro do prazo do aviso: acabou de ser respondido, não pergunta de novo
  if (diaDoAviso(x.e.ultimoBordo + n) <= T) S.resolved = [...(S.resolved || []), chave(p.id, x.q.ini, x.e.ultimoBordo + n)];
}
