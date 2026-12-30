/** Validade de cursos e exames (ASO e Norueguês): faixas, gráficos e avisos de embarque. */
import { cycle, emFerias, type Ciclo } from "./escala";
import type { Curso, Estado, Pessoa } from "./tipos";
import { porNome } from "./texto";

/** Exame médico offshore (Norueguês / OEUK / ENG1): tratado como o ASO, com validade de 2 anos. */
export const NORUEGUES = "Norueguês / OEUK / ENG1";
export const ANOS_NORUEGUES = 2;

export type Faixa = "bad" | "warn" | "ok";
export interface EstadoCurso {
  k: Faixa;
  t: string;
}
export interface EstadoAso extends EstadoCurso {
  g: "bad" | "w60" | "w90" | "ok";
}

export const isAso = (c: { name: string }): boolean => /^ASO/i.test(c.name);
export const isNoruegues = (c: { name: string }): boolean => c.name === NORUEGUES;
/** Exames (ASO e Norueguês): faixas de 60 e 90 dias e quadro próprio, separados dos cursos. */
export const isExame = (c: { name: string }): boolean => isAso(c) || isNoruegues(c);

/** Cursos: vencido, vence em até 90 dias, em dia. */
export function courseState(c: { valid: number }, T: number): EstadoCurso {
  const d = c.valid - T;
  if (d < 0) return { k: "bad", t: "Vencido há " + -d + " dias" };
  if (d <= 90) return { k: "warn", t: "Vence em " + d + " dias" };
  return { k: "ok", t: "Em dia" };
}

/** ASO: vencido, até 60 dias, 61 a 90 dias, em dia. */
export function stAso(c: { valid: number }, T: number): EstadoAso {
  const d = c.valid - T;
  return d < 0
    ? { k: "bad", g: "bad", t: "Vencido há " + -d + " dias" }
    : d <= 60
      ? { k: "warn", g: "w60", t: "Vence em " + d + " dias" }
      : d <= 90
        ? { k: "warn", g: "w90", t: "Vence em " + d + " dias" }
        : { k: "ok", g: "ok", t: "Em dia" };
}

export const estadoQualquer = (c: Curso, T: number): EstadoCurso => (isExame(c) ? stAso(c, T) : courseState(c, T));

export function gruposCursos(courses: Curso[], T: number): Record<Faixa, Curso[]> {
  const g: Record<Faixa, Curso[]> = { bad: [], warn: [], ok: [] };
  courses.filter((c) => !isExame(c)).forEach((c) => g[courseState(c, T).k].push(c));
  return g;
}

function gruposExame(courses: Curso[], T: number, filtro: (c: Curso) => boolean): Record<EstadoAso["g"], Curso[]> {
  const g: Record<EstadoAso["g"], Curso[]> = { bad: [], w60: [], w90: [], ok: [] };
  courses.filter(filtro).forEach((c) => g[stAso(c, T).g].push(c));
  return g;
}

export const gruposAso = (courses: Curso[], T: number) => gruposExame(courses, T, isAso);
export const gruposNoruegues = (courses: Curso[], T: number) => gruposExame(courses, T, isNoruegues);

export type ChaveFaixaBloco = "bad" | "w60" | "w90" | "warn" | "ok";
export interface FaixaBloco {
  k: ChaveFaixaBloco;
  rotulo: string;
  itens: Curso[];
}
/** Um bloco da tela Cursos: um curso (ou o ASO, ou o Norueguês) com quem está em cada faixa de validade. */
export interface BlocoCurso {
  nome: string;
  tipo: "c" | "a" | "n";
  total: number;
  faixas: FaixaBloco[];
}

/**
 * Blocos da tela Cursos: um por curso, com as faixas de validade (cursos: vencido, até 90 dias, em dia;
 * ASO e Norueguês: vencido, até 60, 61 a 90, em dia). Ordem: ASO, Norueguês e os cursos em ordem alfabética.
 * Cada faixa vem da validade mais próxima para a mais distante.
 */
export function blocosCursos(courses: Curso[], T: number): BlocoCurso[] {
  const porCurso = new Map<string, Curso[]>();
  for (const c of courses) {
    const nome = isAso(c) ? "ASO" : isNoruegues(c) ? NORUEGUES : c.name;
    const l = porCurso.get(nome);
    if (l) l.push(c);
    else porCurso.set(nome, [c]);
  }
  const ordem = (n: string) => (n === "ASO" ? 0 : n === NORUEGUES ? 1 : 2);
  const porValidade = (l: Curso[]) => l.sort((a, b) => a.valid - b.valid);
  return [...porCurso]
    .sort(([a], [b]) => ordem(a) - ordem(b) || a.localeCompare(b, "pt-BR"))
    .map(([nome, l]) => {
      const tipo = nome === "ASO" ? "a" : nome === NORUEGUES ? "n" : "c";
      let faixas: FaixaBloco[];
      if (tipo === "c") {
        const g = gruposCursos(l, T);
        faixas = [
          { k: "bad", rotulo: "Vencidos", itens: g.bad },
          { k: "warn", rotulo: "Vencem em até 90 dias", itens: g.warn },
          { k: "ok", rotulo: "Em dia", itens: g.ok },
        ];
      } else {
        const g = gruposExame(l, T, () => true);
        faixas = [
          { k: "bad", rotulo: "Vencidos", itens: g.bad },
          { k: "w60", rotulo: "Vencem em até 60 dias", itens: g.w60 },
          { k: "w90", rotulo: "Vencem entre 61 e 90 dias", itens: g.w90 },
          { k: "ok", rotulo: "Em dia", itens: g.ok },
        ];
      }
      faixas.forEach((f) => porValidade(f.itens));
      return { nome, tipo, total: l.length, faixas };
    });
}

/** Mesmo dia, `anos` depois (29/02 vira 28/02, sem passar do prazo). */
export function somaAnos(dia0: number, anos: number): number {
  const d = new Date(dia0 * 864e5),
    dia = d.getUTCDate();
  d.setUTCFullYear(d.getUTCFullYear() + anos);
  if (d.getUTCDate() !== dia) d.setUTCDate(0); // mês sem esse dia: último dia do mês anterior
  return Math.floor(d.getTime() / 864e5);
}

/** Validade do Norueguês a partir da data do exame: mesmo dia, 2 anos depois. */
export const validadeNoruegues = (exame: number): number => somaAnos(exame, ANOS_NORUEGUES);

/** Altura da barra do gráfico em px (mínimo 6, máximo 120). */
export const alturaBarra = (n: number, max: number): number => Math.max(6, (n / max) * 120);

export interface Aviso {
  key: string;
  res: boolean;
  bad: boolean;
  pessoa: Pessoa;
  curso: string;
  /** "já está vencido" ou "vence em dd/mm/aaaa" (a data vem em `valid`). */
  vencido: boolean;
  valid: number;
  fim: number;
}

/**
 * Avisos do sino: quem está embarcado ou embarca em até 30 dias, com curso/ASO
 * que vence até o último dia a bordo. Crítico se já venceu ou vence antes de embarcar.
 */
export function avisos(S: Estado, T: number): Aviso[] {
  const al: Aviso[] = [];
  S.people
    .filter((p) => p.embark != null)
    .forEach((p) => {
      const c = cycle(p, T, S.hist, S.comp);
      // sem embarque registrado à frente (days = Infinity), não há aviso de embarque
      if (c.st !== "aboard" && c.days > 30) return;
      S.courses
        .filter((k) => k.pid == p.id && k.valid <= c.end)
        .forEach((k) => {
          const before = k.valid < c.next && c.st !== "aboard";
          const key = p.id + "|" + k.name + "|" + k.valid;
          al.push({ key, res: (S.resolved || []).includes(key), bad: k.valid < T || before, pessoa: p, curso: k.name, vencido: k.valid < T, valid: k.valid, fim: c.end });
        });
    });
  return al.sort((a, b) => +b.bad - +a.bad);
}

/** "proj": cartão de projetos ativos (a lista mostra a equipe do projeto escolhido). */
export type ChavePainel = "emb" | "tr" | "folga" | "ag" | "proj" | "cv" | "c60" | "c90" | "av" | "aa" | "nv" | "na";
export interface ItemPessoa {
  p: Pessoa;
  c: Ciclo;
}

/** Grupos dos cartões do painel. */
export function gruposPainel(S: Estado, T: number) {
  const cy: ItemPessoa[] = porNome(S.people).filter((p) => p.embark != null).map((p) => ({ p, c: cycle(p, T, S.hist, S.comp) }));
  const ab = cy.filter((x) => x.c.st === "aboard" && !emFerias(x.p, T)),
    tr = cy.filter((x) => (x.c.st === "transit" || x.c.st === "standby") && !emFerias(x.p, T)),
    // translado e stand-by são dias trabalhados: não contam como folga; a folga compensatória conta
    rs = cy.filter((x) => (x.c.st === "rest" || x.c.st === "comp") && !emFerias(x.p, T)),
    // aguardando embarque: folga acabou (ou ainda não fez o 1º embarque) e o RH registra o próximo
    ag = cy.filter((x) => (x.c.st === "wait" || x.c.st === "future") && !emFerias(x.p, T));
  const dd = (c: Curso) => c.valid - T;
  // colaboradores inativos: os cursos continuam na tela Cursos, mas não são cobrados no Painel
  const inativos = new Set(S.people.filter((p) => p.inativo).map((p) => String(p.id)));
  const cobrados = S.courses.filter((c) => !inativos.has(String(c.pid)));
  // pré-admissão (marcada e sem data de admissão): o ASO só é cobrado depois da admissão
  const preAdmissao = new Set(S.people.filter((p) => p.pre && p.adm == null).map((p) => String(p.id)));
  const C = cobrados.filter((c) => !isExame(c)),
    A = cobrados.filter((c) => isAso(c) && !preAdmissao.has(String(c.pid))),
    N = cobrados.filter(isNoruegues);
  const pessoas: Record<"emb" | "tr" | "folga" | "ag", [string, ItemPessoa[]]> = {
    emb: ["Embarcados hoje", ab],
    tr: ["Em translado ou stand-by hoje", tr],
    folga: ["De folga hoje", rs],
    ag: ["Aguardando embarque", ag],
  };
  const cursos: Record<"cv" | "c60" | "c90" | "av" | "aa" | "nv" | "na", [string, Curso[]]> = {
    cv: ["Cursos vencidos", C.filter((c) => dd(c) < 0)],
    c60: ["Cursos que vencem em até 60 dias", C.filter((c) => dd(c) >= 0 && dd(c) <= 60)],
    c90: ["Cursos que vencem entre 61 e 90 dias", C.filter((c) => dd(c) > 60 && dd(c) <= 90)],
    av: ["ASOs vencidos", A.filter((c) => dd(c) < 0)],
    // exames a vencer: até 90 dias, como os cursos e o quadro da tela Cursos (faixas de 60 e de 61 a 90 dias)
    aa: ["ASOs a vencer (até 90 dias)", A.filter((c) => dd(c) >= 0 && dd(c) <= 90)],
    nv: ["Norueguês vencidos", N.filter((c) => dd(c) < 0)],
    na: ["Norueguês a vencer (até 90 dias)", N.filter((c) => dd(c) >= 0 && dd(c) <= 90)],
  };
  return { cy, pessoas, cursos };
}
