/**
 * Escala de embarque com translado (setor Ambiental).
 *
 * Um ciclo tem cinco etapas:
 *   translado de ida → stand-by → a bordo → translado de volta → folga
 * - Translado de ida: `ti` dias antes do stand-by (ou do embarque, sem stand-by; padrão 1: o dia anterior). Dia trabalhado, sem folga.
 * - Stand-by: `sb` dias em terra entre o translado de ida e o embarque (padrão 0), quando o colaborador já viajou
 *   mas ainda não subiu a bordo. Dia trabalhado, sem folga e fora da dobra.
 * - A bordo: `dias` + `dobra` dias, a partir do embarque (o dia do embarque é o dia 1).
 * - Translado de volta: `tv` dias depois do último dia a bordo (padrão 0: volta no próprio último dia).
 * - Folga: tantos dias quanto os dias a bordo, a partir do dia seguinte ao translado de volta.
 *   O translado não gera folga.
 * Com o padrão, o ciclo 42x42 dura 1 + 42 + 42 = 85 dias.
 * Dados antigos, sem `ti`/`tv`, usam o padrão.
 *
 * Sem embarques automáticos (desde 29/12/2026): o sistema não prevê o próximo embarque. Depois da folga, o
 * colaborador fica "Aguardando embarque" até o RH registrar o próximo (só quem tem acesso de edição registra).
 *
 * Folga não gozada: quando um embarque registrado começa (translado de ida) durante a folga do anterior, os dias de
 * folga que sobraram viram saldo a compensar. O RH registra a compensação (início e dias) num período "Aguardando
 * embarque"; nesses dias o colaborador aparece em "Folga compensatória".
 *
 * Escala livre (Geólogos de Poço): cada embarque é registrado quando acontece. Não há folga calculada:
 * depois do último dia trabalhado o colaborador fica "Aguardando embarque" até o próximo registrado.
 */
import { fmt } from "./datas";
import type { Barco, Compensacao, Embarque, Estado, Pessoa } from "./tipos";
import { porNome } from "./texto";

/** Setores com escala livre: embarque a embarque, sem folga calculada (ver o topo do arquivo). */
export const SETORES_ESCALA_LIVRE = ["geologos"];
export const escalaLivre = (p: { setor?: string | null } | null | undefined): boolean => !!p && SETORES_ESCALA_LIVRE.includes((p.setor || "").trim());

/** Dias de translado de ida antes do embarque (padrão). */
export const TI_PADRAO = 1;
/** Dias de translado de volta depois do último dia a bordo (padrão: volta no último dia a bordo). */
export const TV_PADRAO = 0;

export const diasIda = (x: { ti?: number | null }): number => (x.ti != null && x.ti >= 0 ? x.ti : TI_PADRAO);
export const diasVolta = (x: { ti?: number | null; tv?: number | null }): number => (x.tv != null && x.tv >= 0 ? x.tv : TV_PADRAO);
export const diasStandBy = (x: { sb?: number | null }): number => (x.sb != null && x.sb > 0 ? x.sb : 0);

/** Limite de dias de stand-by de um embarque. */
export const SB_MAX = 30;

/** Confere os dias de stand-by; null se estiver certo. */
export function erroStandBy(sb: number): string | null {
  if (!Number.isInteger(sb) || sb < 0 || sb > SB_MAX) return "Stand-by: informe de 0 a " + SB_MAX + " dias.";
  return null;
}

/**
 * Dias de translado de ida a partir das datas: o intervalo entre o 1º dia do translado e o embarque, menos o stand-by.
 * Sem data de translado, o padrão (dia anterior ao stand-by ou ao embarque).
 */
export const idaDasDatas = (embarque: number, ida: number | null, sb: number): number => (ida == null ? TI_PADRAO : embarque - ida - sb);

/** Erros do translado de ida com stand-by (null = ok). `ti` já sem o stand-by (ver idaDasDatas). */
export function erroIda(ti: number, sb: number): string | null {
  const e = erroStandBy(sb);
  if (e) return e;
  if (sb > 0 && Number.isFinite(ti) && ti < 0) return "Os dias de stand-by não cabem entre o translado de ida e o embarque. Confira as datas.";
  return erroTranslado(ti, TV_PADRAO);
}

/** Confere os dias de translado (a partir das datas informadas); null se estiver tudo certo. */
export function erroTranslado(ti: number, tv: number): string | null {
  if (!Number.isFinite(ti) || ti < 0) return "O translado de ida não pode ser depois da data de embarque.";
  if (ti > 10) return "O translado de ida está mais de 10 dias antes do embarque. Confira a data.";
  if (!Number.isFinite(tv) || tv < 0) return "O translado de volta não pode ser antes do último dia a bordo.";
  if (tv > 10) return "O translado de volta está mais de 10 dias depois do último dia a bordo. Confira a data.";
  return null;
}

/** Datas de um ciclo (números de dia). */
export interface Etapas {
  /** 1º dia do translado de ida (= standBy quando não há translado). */
  ida: number;
  /** 1º dia de stand-by (= ini quando não há stand-by). */
  standBy: number;
  /** Embarque (1º dia a bordo). */
  ini: number;
  /** Dias a bordo (com dobra). */
  A: number;
  ultimoBordo: number;
  /** Último dia trabalhado: último dia a bordo ou do translado de volta. */
  volta: number;
  folgaIni: number;
  folgaFim: number;
  /** 1º dia "Aguardando embarque": o dia seguinte ao fim da folga (escala livre: ao último dia trabalhado). */
  aguardaDesde: number;
}

/** `livre`: escala livre, sem folga (folgaFim = último dia trabalhado). Nenhum embarque é previsto: o próximo é sempre registrado pelo RH. */
export function etapas(ini: number, A: number, ti: number = TI_PADRAO, tv: number = TV_PADRAO, sb: number = 0, livre = false): Etapas {
  const ultimoBordo = ini + A - 1,
    volta = ultimoBordo + tv,
    folgaFim = livre ? volta : volta + A;
  return { ida: ini - sb - ti, standBy: ini - sb, ini, A, ultimoBordo, volta, folgaIni: volta + 1, folgaFim, aguardaDesde: folgaFim + 1 };
}

/** Data do próximo embarque para as telas ("—" quando não há embarque registrado). */
export const fmtProximo = (n: number): string => (Number.isFinite(n) ? fmt(n) : "—");

export interface Ciclo {
  /**
   * future: antes do translado de ida (1º embarque); transit: em translado; standby: em terra aguardando o embarque; aboard: a bordo;
   * rest: de folga; wait: "Aguardando embarque" (folga acabou e não há próximo embarque registrado, ou há um registrado mais à frente);
   * comp: folga compensatória (compensação de folga não gozada registrada pelo RH, num período que seria "wait").
   */
  st: "future" | "transit" | "standby" | "aboard" | "rest" | "wait" | "comp";
  /** Folga compensatória: início, último dia e dias da compensação (day = dia dentro dela). */
  comp?: { ini: number; fim: number; dias: number };
  /** No translado: de ida (antes do embarque) ou de volta (depois do último dia a bordo). */
  sentido?: "ida" | "volta";
  /** Dia dentro da etapa (a bordo: dia 1 = embarque; folga: dia 1 = 1º dia de folga). */
  day: number;
  /** Dias a bordo deste ciclo (com dobra). */
  L: number;
  /** Embarque deste ciclo. */
  start: number;
  first: boolean;
  dobra: number;
  /** Próximo embarque registrado (no futuro e no translado de ida: o embarque deste ciclo); Infinity se não houver. */
  next: number;
  days: number;
  /** Último dia a bordo do embarque atual ou do próximo (avisos de cursos). */
  end: number;
  /** Posição no ciclo, a partir do translado de ida, e tamanho do ciclo (barra da Equipe hoje). */
  pos: number;
  tot: number;
  /** Dias de translado de volta deste ciclo. */
  tv: number;
  /** Escala livre: sem folga (depois do último dia trabalhado, "wait"). */
  livre?: boolean;
  /** Datas do ciclo. */
  e: Etapas;
}

/**
 * O colaborador com os dados do embarque que vale no dia T. A ficha guarda o embarque registrado mais recente; quando
 * o RH já registrou o próximo com a pessoa ainda no anterior (translado, stand-by ou a bordo), o que vale é o anterior.
 * Com mais de um embarque à frente, vale o que começa primeiro. Sem diferença, devolve a própria ficha.
 */
export function noEmbarqueDoDia(p: Pessoa, T: number, hist: Embarque[] | undefined): Pessoa {
  if (p.embark == null) return p;
  const livre = escalaLivre(p);
  if (T >= etapas(p.embark, (p.dias ?? 0) + (p.dobra || 0), diasIda(p), diasVolta(p), diasStandBy(p), livre).ida) return p;
  const l = (hist || []).filter((h) => h.pid == p.id && h.ini < (p.embark as number)).sort((a, b) => a.ini - b.ini);
  const h = l.find((x) => T <= trabalho(x, livre).volta);
  if (!h) return p;
  return semStandByZero({ ...p, embark: h.ini, dias: h.dias, dobra: h.dobra || 0, boat: h.boat !== undefined ? h.boat : p.boat, ti: diasIda(h), tv: diasVolta(h) }, diasStandBy(h));
}

/** Barco em que o colaborador está hoje; em terra, o do próximo embarque registrado (ou o último). */
export const barcoDoDia = (S: { hist?: Embarque[] }, p: Pessoa, T: number): number | null | undefined => noEmbarqueDoDia(p, T, S.hist).boat;

/**
 * Situação do ciclo de quem tem escala (p.embark = embarque registrado mais recente). Não há previsão: depois da
 * folga, "wait" (Aguardando embarque) até o RH registrar o próximo. Com `hist`, antes do translado de ida de um
 * embarque já registrado mais à frente, diz se o colaborador ainda está na folga do anterior ("rest") ou já
 * aguardando ("wait"); sem `hist` (ou sem anterior), "future". Com `comp`, um dia "wait" coberto por compensação de folga é "comp".
 */
export function cycle(ficha: Pessoa, T: number, hist?: Embarque[], comp?: Compensacao[]): Ciclo {
  const p = noEmbarqueDoDia(ficha, T, hist);
  const dob = p.dobra || 0,
    A = (p.dias ?? 0) + dob,
    livre = escalaLivre(p);
  const e = etapas(p.embark as number, A, diasIda(p), diasVolta(p), diasStandBy(p), livre);
  const o = { L: e.A, start: e.ini, first: true, dobra: dob, pos: Math.max(0, T - e.ida), tot: e.folgaFim - e.ida + 1, tv: e.volta - e.ultimoBordo, e, ...(livre ? { livre } : {}) };
  if (T < e.ida) {
    const prox = { next: e.ini, days: e.ini - T, end: e.ultimoBordo };
    const ant = anterior(p, hist, e.ini);
    if (!ant) return { ...o, ...prox, st: "future", day: 0 };
    // já embarcou antes: de folga do anterior, ou aguardando o embarque registrado
    if (T <= ant.folgaFim) return { ...o, ...prox, pos: 0, st: "rest", day: T - ant.volta };
    const cp = compensacaoEm(comp, p.id, T);
    return cp ? { ...o, ...prox, pos: 0, ...emCompensacao(cp, T) } : { ...o, ...prox, pos: 0, st: "wait", day: T - ant.folgaFim };
  }
  if (T < e.standBy) return { ...o, st: "transit", sentido: "ida", day: T - e.ida + 1, next: e.ini, days: e.ini - T, end: e.ultimoBordo };
  if (T < e.ini) return { ...o, st: "standby", day: T - e.standBy + 1, next: e.ini, days: e.ini - T, end: e.ultimoBordo };
  // sem previsão: depois deste embarque, só o que o RH já registrou à frente
  const prox = p === ficha ? Infinity : Math.min(...(hist || []).filter((h) => h.pid == p.id && h.ini > e.ini).map((h) => h.ini), ficha.embark as number);
  const sem = { next: prox, days: prox - T, end: e.ultimoBordo };
  if (T <= e.ultimoBordo) return { ...o, ...sem, st: "aboard", day: T - e.ini + 1 };
  if (T <= e.volta) return { ...o, ...sem, st: "transit", sentido: "volta", day: T - e.ultimoBordo };
  if (T <= e.folgaFim) return { ...o, ...sem, st: "rest", day: T - e.volta };
  const cp = compensacaoEm(comp, p.id, T);
  if (cp) return { ...o, ...sem, pos: o.tot, ...emCompensacao(cp, T) };
  return { ...o, ...sem, pos: o.tot, st: "wait", day: T - e.folgaFim };
}

/** Último dia de uma compensação de folga. */
export const fimCompensacao = (c: Compensacao): number => c.ini + c.dias - 1;

/** Compensação de folga do colaborador que inclui o dia T (ou undefined). */
export const compensacaoEm = (comp: Compensacao[] | undefined, pid: number, T: number): Compensacao | undefined =>
  (comp || []).find((c) => c.pid == pid && T >= c.ini && T <= fimCompensacao(c));

const emCompensacao = (c: Compensacao, T: number) => ({ st: "comp" as const, day: T - c.ini + 1, comp: { ini: c.ini, fim: fimCompensacao(c), dias: c.dias } });

/** Etapas do embarque registrado imediatamente antes de `ini` (null se não houver). */
function anterior(p: Pessoa, hist: Embarque[] | undefined, ini: number): Etapas | null {
  const h = (hist || []).filter((x) => x.pid == p.id && x.ini < ini).sort((a, b) => b.ini - a.ini)[0];
  return h ? trabalho(h, escalaLivre(p)) : null;
}

export const emFerias = (p: Pessoa, T: number): boolean => p.fIni != null && p.fFim != null && T >= p.fIni && T <= p.fFim;

export const temEscala = (p: Pessoa): boolean => p.embark != null;

export const barco = (S: Pick<Estado, "boats">, id: number | null | undefined): Barco | null =>
  id == null ? null : (S.boats || []).find((b) => b.id == id) || null;

export const nomeBarco = (S: Pick<Estado, "boats">, id: number | null | undefined): string => barco(S, id)?.name || "";

export const pessoa = (S: Pick<Estado, "people">, id: number | string | null | undefined): Pessoa | undefined =>
  id == null || id === "" ? undefined : S.people.find((p) => p.id == id);

export type Situacao =
  | { k: "ferias"; sub: string; fim: number }
  | { k: "none"; sub: "" }
  | { k: "emb"; c: Ciclo; barco: string; fim: number }
  | { k: "translado"; c: Ciclo; sentido: "ida" | "volta"; embarque: number }
  | { k: "standby"; c: Ciclo; embarque: number }
  /** De folga (proximo: embarque já registrado, ou Infinity). Também quem ainda não fez o 1º embarque registrado. */
  | { k: "folga"; c: Ciclo; proximo: number }
  /** Aguardando embarque: a folga acabou; `proximo` = embarque já registrado mais à frente, ou Infinity (o RH ainda não registrou). */
  | { k: "aguardando"; c: Ciclo; desde: number; proximo: number }
  /** Folga compensatória: compensando folga não gozada até `fim`; `proximo` como em "aguardando". */
  | { k: "compensa"; c: Ciclo; fim: number; proximo: number };

/** Situação do colaborador hoje (férias têm prioridade sobre a escala). Com `hist`, separa folga de "Aguardando embarque" antes de um embarque registrado. */
export function situacao(S: Pick<Estado, "boats"> & { hist?: Embarque[]; comp?: Compensacao[] }, p: Pessoa, T: number): Situacao {
  if (emFerias(p, T)) return { k: "ferias", sub: "", fim: p.fFim as number };
  if (p.embark == null) return { k: "none", sub: "" };
  const c = cycle(p, T, S.hist, S.comp);
  if (c.st === "comp") return { k: "compensa", c, fim: (c.comp as { fim: number }).fim, proximo: c.next };
  if (c.st === "wait") return { k: "aguardando", c, desde: T - c.day + 1, proximo: c.next };
  if (c.st === "aboard") return { k: "emb", c, barco: nomeBarco(S, barcoDoDia(S, p, T)), fim: c.end };
  if (c.st === "transit") return { k: "translado", c, sentido: c.sentido as "ida" | "volta", embarque: c.next };
  if (c.st === "standby") return { k: "standby", c, embarque: c.next };
  return { k: "folga", c, proximo: c.next };
}

/** Prévia do registro de embarque: `ti` dias de translado de ida, `tv` de volta e `sb` de stand-by. */
export function previaRegistro(d: number, n: number, ti: number = TI_PADRAO, tv: number = TV_PADRAO, sb: number = 0, livre = false) {
  const e = etapas(d, n, ti, tv, sb, livre);
  return {
    folga: livre ? 0 : n,
    translado: ti + tv,
    standBy: sb,
    trabalhados: n + ti + tv + sb,
    ida: e.ida,
    inicioStandBy: e.standBy,
    inicio: d,
    ultimoBordo: e.ultimoBordo,
    volta: e.volta,
    inicioFolga: e.folgaIni,
    ultimoFolga: e.folgaFim,
    /** Sem previsão: depois da folga, aguardando o próximo embarque registrado. */
    aguardaDesde: e.aguardaDesde,
  };
}

/** Prévia da dobra para quem está embarcado (o translado de volta acompanha o último dia a bordo). */
export function previaDobra(c: Ciclo, n: number) {
  const L2 = c.L + n,
    e = etapas(c.start, L2, c.e.standBy - c.e.ida, c.tv, c.e.ini - c.e.standBy, c.livre);
  return { L: c.L, L2, ultimoBordo: e.ultimoBordo, ultimoFolga: e.folgaFim, aguardaDesde: e.aguardaDesde };
}

/** Registra um embarque (muda o estado recebido). `ti`/`tv`: dias de translado de ida e de volta; `sb`: dias de stand-by. */
export function registrarEmbarque(S: Estado, pid: number, embark: number, dias: number, boat: number | null, ti: number = TI_PADRAO, tv: number = TV_PADRAO, sb: number = 0): Pessoa | undefined {
  const p = pessoa(S, pid);
  if (!p) return undefined;
  p.embark = embark;
  p.dias = dias;
  p.dobra = 0;
  p.boat = boat;
  p.ti = ti;
  p.tv = tv;
  semStandByZero(p, sb);
  S.hist = (S.hist || []).filter((h) => !(h.pid === p.id && h.ini === p.embark)).concat([semStandByZero({ pid: p.id, ini: embark, dias, dobra: 0, boat, ti, tv }, sb)]);
  return p;
}

/** Dados de um embarque já registrado, como corrigidos por quem tem Acesso total. */
export interface CorrecaoEmbarque {
  ini: number;
  dias: number;
  dobra: number;
  boat: number | null;
  ti: number;
  tv: number;
  /** Dias de stand-by (ausente = 0). */
  sb?: number;
}

/** Grava `sb` só quando há stand-by (dados sem stand-by ficam iguais aos de antes). */
export function semStandByZero<X extends Embarque | Pessoa>(x: X, sb: number): X {
  if (sb > 0) x.sb = sb;
  else delete x.sb;
  return x;
}

/** Período de trabalho (do translado de ida ao de volta) de um embarque. */
const trabalho = (h: { ini: number; dias: number; dobra?: number; ti?: number; tv?: number; sb?: number }, livre = false) =>
  etapas(h.ini, h.dias + (h.dobra || 0), diasIda(h), diasVolta(h), diasStandBy(h), livre);

/** Erro da correção de um embarque (null = ok): valores válidos e sem sobrepor outro embarque registrado do colaborador. */
export function erroCorrecao(S: Estado, pid: number, iniAntigo: number, c: CorrecaoEmbarque): string | null {
  if (!Number.isFinite(c.ini)) return "Informe a data de embarque.";
  if (!Number.isInteger(c.dias) || c.dias < 1 || c.dias > 120) return "Dias a bordo: informe de 1 a 120.";
  if (!Number.isInteger(c.dobra) || c.dobra < 0 || c.dobra > 60) return "Dobra: informe de 0 a 60 dias.";
  const t = erroIda(c.ti, c.sb || 0) || erroTranslado(c.ti, c.tv);
  if (t) return t;
  const e = trabalho(c);
  for (const h of S.hist || []) {
    if (h.pid !== pid || h.ini === iniAntigo) continue;
    const o = trabalho(h);
    if (e.ida <= o.volta && o.ida <= e.volta) return "Esse período se sobrepõe a outro embarque registrado (" + fmt(o.ini) + " a " + fmt(o.ultimoBordo) + ").";
  }
  return erroSobreCompensacao(S, pid, e);
}

/**
 * Um embarque (do translado de ida ao fim da folga) não pode cair sobre uma compensação de folga registrada: ela começa
 * depois da folga. Vale para registro, correção e dobra (que empurra a folga).
 */
function erroSobreCompensacao(S: Pick<Estado, "comp">, pid: number, e: Etapas): string | null {
  const c = (S.comp || []).find((x) => x.pid == pid && e.ida <= fimCompensacao(x) && x.ini <= e.folgaFim);
  return c
    ? "Há uma folga compensatória registrada de " + fmt(c.ini) + " a " + fmt(fimCompensacao(c)) + ", que ficaria dentro desse embarque ou da folga dele. Quem tem Acesso total pode apagá-la na ficha do colaborador (aba Embarques)."
    : null;
}

/**
 * Erro do registro de um embarque novo (null = ok): o trabalho (translado de ida ao de volta) não pode se sobrepor ao de
 * outro embarque registrado do colaborador nem a uma compensação de folga. Registrar na mesma data substitui o embarque.
 * Começar durante a folga do anterior é permitido (convocação antecipada): a folga que sobra vira não gozada.
 */
export function erroNovoEmbarque(S: Pick<Estado, "hist" | "comp">, pid: number, ini: number, dias: number, ti: number = TI_PADRAO, tv: number = TV_PADRAO, sb: number = 0): string | null {
  const e = etapas(ini, dias, ti, tv, sb);
  for (const h of S.hist || []) {
    if (h.pid != pid || h.ini === ini) continue;
    const o = trabalho(h);
    if (e.ida <= o.volta && o.ida <= e.volta) return "Esse período se sobrepõe ao embarque registrado de " + fmt(o.ini) + " a " + fmt(o.ultimoBordo) + " (com os translados). Confira as datas.";
  }
  return erroSobreCompensacao(S, pid, e);
}

/** Folga não gozada de um embarque: a folga dele foi interrompida pelo translado de ida do embarque seguinte (convocação antecipada). */
export interface FolgaNaoGozada {
  /** Embarque cuja folga ficou incompleta. */
  embarque: number;
  /** Embarque seguinte (convocação) e 1º dia do translado de ida dele. */
  convocacao: number;
  ida: number;
  /** Último dia de folga que o colaborador teria. */
  folgaFim: number;
  dias: number;
}

/** Folgas não gozadas do colaborador nos embarques registrados (escala livre não tem folga calculada). */
export function folgasNaoGozadas(p: Pessoa, hist: Embarque[] | undefined): FolgaNaoGozada[] {
  if (escalaLivre(p)) return [];
  const l = (hist || []).filter((h) => h.pid == p.id).sort((a, b) => a.ini - b.ini),
    out: FolgaNaoGozada[] = [];
  for (let i = 1; i < l.length; i++) {
    const a = trabalho(l[i - 1]),
      b = trabalho(l[i]);
    // começa na folga do anterior (antes disso seria sobreposição, recusada no registro)
    if (b.ida > a.volta && b.ida <= a.folgaFim) out.push({ embarque: l[i - 1].ini, convocacao: l[i].ini, ida: b.ida, folgaFim: a.folgaFim, dias: a.folgaFim - b.ida + 1 });
  }
  return out;
}

/** Saldo de folga a compensar: não gozada acumulada − dias já compensados. */
export function saldoFolga(S: Pick<Estado, "hist" | "comp">, p: Pessoa): { naoGozados: number; compensados: number; saldo: number } {
  const naoGozados = folgasNaoGozadas(p, S.hist).reduce((s, x) => s + x.dias, 0),
    compensados = (S.comp || []).filter((c) => c.pid == p.id).reduce((s, c) => s + c.dias, 0);
  return { naoGozados, compensados, saldo: naoGozados - compensados };
}

/** Compensações do colaborador, da mais recente para a mais antiga. */
export const compensacoes = (S: Pick<Estado, "comp">, pid: number): Compensacao[] => (S.comp || []).filter((c) => c.pid == pid).sort((a, b) => b.ini - a.ini);

/**
 * Erro de uma compensação nova (null = ok). Precisa caber no saldo, começar depois da folga de um embarque registrado
 * (período "Aguardando embarque") e não cobrir embarque registrado (com os translados), folga nem outra compensação.
 */
export function erroCompensacao(S: Pick<Estado, "hist" | "comp">, p: Pessoa, ini: number, dias: number): string | null {
  if (escalaLivre(p)) return "Escala livre não tem folga calculada, então não há folga a compensar.";
  if (!Number.isFinite(ini)) return "Informe a data de início da compensação.";
  if (!Number.isInteger(dias) || dias < 1) return "Informe quantos dias de folga serão compensados (pelo menos 1).";
  const { saldo } = saldoFolga(S, p);
  if (saldo < 1) return "O colaborador não tem folga não gozada a compensar.";
  if (dias > saldo) return "O colaborador tem " + saldo + (saldo === 1 ? " dia" : " dias") + " de folga a compensar, menos que os " + dias + " informados.";
  const fim = ini + dias - 1,
    regs = (hist: Embarque[] | undefined) => (hist || []).filter((h) => h.pid == p.id).map((h) => trabalho(h));
  const es = regs(S.hist);
  const dentro = es.find((e) => ini >= e.ida && ini <= e.folgaFim);
  if (dentro)
    return "Em " + fmt(ini) + " o colaborador está no embarque de " + fmt(dentro.ini) + " ou na folga dele (até " + fmt(dentro.folgaFim) + "). A compensação começa depois da folga, quando ele está aguardando embarque.";
  if (!es.some((e) => e.folgaFim < ini)) return "A compensação começa depois da folga de um embarque registrado.";
  const cobre = es.find((e) => e.ida <= fim && ini <= e.folgaFim);
  if (cobre) return "A compensação até " + fmt(fim) + " cobre o embarque registrado de " + fmt(cobre.ini) + " (com o translado de ida, em " + fmt(cobre.ida) + ").";
  const outra = (S.comp || []).find((c) => c.pid == p.id && c.ini <= fim && ini <= fimCompensacao(c));
  if (outra) return "Já há uma compensação de " + fmt(outra.ini) + " a " + fmt(fimCompensacao(outra)) + " nesse período.";
  return null;
}

/** Registra uma compensação de folga (muda o estado recebido; confira antes com erroCompensacao). */
export function registrarCompensacao(S: Estado, c: Compensacao): void {
  S.comp = (S.comp || []).filter((x) => !(x.pid == c.pid && x.ini === c.ini)).concat([c.obs ? c : { pid: c.pid, ini: c.ini, dias: c.dias }]);
}

/** Apaga uma compensação de folga (só Acesso total; o servidor recusa para os demais). Devolve false se não achou. */
export function apagarCompensacao(S: Estado, pid: number, ini: number): boolean {
  const n = (S.comp || []).length;
  S.comp = (S.comp || []).filter((x) => !(x.pid == pid && x.ini === ini));
  return S.comp.length < n;
}

/** Mantém os dados do colaborador iguais aos do embarque registrado mais recente. */
function alinharAoMaisRecente(S: Estado, p: Pessoa): void {
  const u = (S.hist || []).filter((h) => h.pid === p.id).sort((a, b) => b.ini - a.ini)[0];
  if (!u) return;
  p.embark = u.ini;
  p.dias = u.dias;
  p.dobra = u.dobra || 0;
  if (u.boat !== undefined) p.boat = u.boat;
  p.ti = diasIda(u);
  p.tv = diasVolta(u);
  semStandByZero(p, diasStandBy(u));
}

/** Embarque registrado mais recente do colaborador (data de início) ou null. */
const maisRecente = (S: Estado, pid: number): number | null => {
  const l = (S.hist || []).filter((h) => h.pid === pid).map((h) => h.ini);
  return l.length ? Math.max(...l) : null;
};

/**
 * Garante que o embarque do período esteja registrado no histórico. Embarques lançados pelos campos
 * da escala na ficha (dados antigos) ainda não estão: ao corrigi-los ou dar dobra pela ficha, viram
 * registrados com os mesmos dados. Devolve true se registrou agora.
 */
export function registrarPeriodo(S: Estado, pid: number, x: Periodo): boolean {
  S.hist = S.hist || [];
  if (S.hist.some((h) => h.pid === pid && h.ini === x.ini)) return false;
  S.hist.push(semStandByZero({ pid, ini: x.ini, dias: x.dias, dobra: x.dobra, boat: x.boat ?? null, ti: x.ti, tv: x.tv }, x.sb || 0));
  return true;
}

/** Corrige um embarque já registrado (só Acesso total; muda o estado recebido). */
export function corrigirEmbarque(S: Estado, pid: number, iniAntigo: number, c: CorrecaoEmbarque): Pessoa | undefined {
  const p = pessoa(S, pid);
  if (!p) return undefined;
  const eraUltimo = maisRecente(S, pid) === iniAntigo;
  S.hist = (S.hist || [])
    .filter((h) => !(h.pid === pid && h.ini === iniAntigo))
    .concat([semStandByZero({ pid, ini: c.ini, dias: c.dias, dobra: c.dobra, boat: c.boat, ti: c.ti, tv: c.tv }, c.sb || 0)]);
  if (eraUltimo || maisRecente(S, pid) === c.ini) alinharAoMaisRecente(S, p);
  return p;
}

/** Apaga um embarque registrado (só Acesso total). O colaborador precisa manter ao menos um; devolve false se não apagou. */
export function apagarEmbarque(S: Estado, pid: number, ini: number): boolean {
  const p = pessoa(S, pid);
  const dele = (S.hist || []).filter((h) => h.pid === pid);
  if (!p || dele.length < 2 || !dele.some((h) => h.ini === ini)) return false;
  const eraUltimo = maisRecente(S, pid) === ini;
  S.hist = S.hist.filter((h) => !(h.pid === pid && h.ini === ini));
  if (eraUltimo) alinharAoMaisRecente(S, p);
  return true;
}

/**
 * Pode receber dobra: a bordo, no translado de volta ou de folga desse embarque. A dobra vai para o embarque
 * atual (o que está em andamento ou acabou de terminar) e empurra o fim dele e a folga. No translado de ida,
 * antes do 1º embarque ou aguardando embarque, não há embarque recente para receber dias a mais.
 * (Na escala livre não há folga: a dobra vale só a bordo ou no translado de volta.)
 */
export const podeDarDobra = (c: Ciclo): boolean =>
  // pos > 0: a folga é do embarque atual (pos 0 = folga do anterior, antes de um embarque já registrado mais à frente)
  c.st === "aboard" || (c.st === "rest" && !c.livre && c.pos > 0) || (c.st === "transit" && c.sentido === "volta");

/** A dobra de hoje iria para um embarque que não é o último registrado? Para o servidor isso é correção de embarque (perfil próprio). */
export const dobraECorrecao = (p: Pessoa, T: number, hist: Embarque[] | undefined): boolean => noEmbarqueDoDia(p, T, hist).embark !== p.embark;

/** Erro de dar `n` dias de dobra ao embarque atual (null = ok): a folga empurrada não pode cobrir outro embarque registrado nem uma compensação. */
export function erroDobra(S: Estado, pid: number, n: number, T: number = Infinity): string | null {
  const ficha = pessoa(S, pid);
  if (!ficha || ficha.embark == null) return null;
  const p = noEmbarqueDoDia(ficha, T, S.hist);
  if (p.embark == null) return null;
  return erroCorrecao(S, pid, p.embark, { ini: p.embark, dias: p.dias as number, dobra: (p.dobra || 0) + n, boat: p.boat ?? null, ti: diasIda(p), tv: diasVolta(p), sb: diasStandBy(p) });
}

/** Adiciona dias de dobra ao embarque atual (muda o estado recebido). */
export function adicionarDobra(S: Estado, pid: number, n: number, T: number): Pessoa | undefined {
  const p = pessoa(S, pid);
  if (!p || p.embark == null) return undefined;
  if (!podeDarDobra(cycle(p, T, S.hist))) return undefined;
  // já há outro embarque registrado à frente: a dobra vai para o embarque em andamento, sem mexer no próximo
  const atual = noEmbarqueDoDia(p, T, S.hist);
  if (atual.embark !== p.embark) {
    const h = (S.hist || []).find((x) => x.pid === p.id && x.ini === atual.embark);
    if (!h) return undefined;
    h.dobra = (h.dobra || 0) + n;
    return p;
  }
  p.dobra = (p.dobra || 0) + n;
  S.hist = S.hist || [];
  const hh = S.hist.find((x) => x.pid === p.id && x.ini === p.embark);
  if (hh) hh.dobra = p.dobra;
  else S.hist.push(semStandByZero({ pid: p.id, ini: p.embark as number, dias: p.dias as number, dobra: p.dobra, boat: p.boat, ti: diasIda(p), tv: diasVolta(p) }, diasStandBy(p)));
  return p;
}

export interface Periodo {
  ini: number;
  dias: number;
  dobra: number;
  boat: number | null | undefined;
  src: "Registrado" | "Previsto";
  /** Dias de translado de ida e de volta. */
  ti: number;
  tv: number;
  /** Dias de stand-by antes do embarque (ausente = 0). */
  sb?: number;
  /** Escala livre: sem folga calculada. */
  livre?: boolean;
}

/** Datas de um período do histórico. */
export const etapasPeriodo = (x: Periodo): Etapas => etapas(x.ini, x.dias + x.dobra, x.ti, x.tv, x.sb, x.livre);

/**
 * Embarques registrados do colaborador (sem previsão: os próximos são sempre registrados pelo RH).
 * Sem nenhum no histórico, o embarque dos campos da escala da ficha (dados antigos) entra como "Previsto".
 * `ate` fica por compatibilidade.
 */
export function periodos(p: Pessoa, hist: Embarque[] | undefined, _ate?: number): Periodo[] {
  const out: Periodo[] = (hist || [])
    .filter((h) => h.pid == p.id)
    .sort((a, b) => a.ini - b.ini)
    .map((h) => ({ ini: h.ini, dias: h.dias, dobra: h.dobra || 0, boat: h.boat !== undefined ? h.boat : p.boat, src: "Registrado" as const, ti: diasIda(h), tv: diasVolta(h), sb: diasStandBy(h) }));
  const livre = escalaLivre(p);
  if (livre) out.forEach((x) => (x.livre = true));
  if (!out.length && p.embark != null)
    out.push({ ini: p.embark, dias: p.dias as number, dobra: p.dobra || 0, boat: p.boat, src: "Previsto", ti: diasIda(p), tv: diasVolta(p), sb: diasStandBy(p), ...(livre ? { livre } : {}) });
  return out;
}

export type DiaSituacao = "Translado" | "Stand-by" | "A bordo" | "Dobra" | "Folga";

export interface Calculo {
  p: Pessoa;
  per: Periodo[];
  de: number;
  ate: number;
  dias: [number, DiaSituacao, Periodo["src"]][];
  /** Dias a bordo (com dobra). */
  ab: number;
  dob: number;
  /** Dias de translado (trabalhados, sem folga). */
  tr: number;
  /** Dias de stand-by (trabalhados, sem folga e fora da dobra). */
  sb: number;
  fo: number;
}

/** Dias de translado, stand-by, a bordo, de dobra e de folga no intervalo (histórico e exportação). Trabalhados = ab + tr + sb. */
export function calc(p: Pessoa, hist: Embarque[] | undefined, de0: number | null, ate: number): Calculo {
  const per = periodos(p, hist, ate),
    de = de0 == null ? (per.length ? etapasPeriodo(per[0]).ida : ate) : de0,
    m = new Map<number, { s: DiaSituacao; src: Periodo["src"] }>();
  per.forEach((x) => {
    const e = etapasPeriodo(x);
    for (let d = e.ida; d < e.standBy; d++) m.set(d, { s: "Translado", src: x.src });
    for (let d = e.standBy; d < e.ini; d++) m.set(d, { s: "Stand-by", src: x.src });
    for (let d = e.ini; d <= e.ultimoBordo; d++) m.set(d, { s: d >= x.ini + x.dias ? "Dobra" : "A bordo", src: x.src });
    for (let d = e.ultimoBordo + 1; d <= e.volta; d++) m.set(d, { s: "Translado", src: x.src });
    for (let d = e.folgaIni; d <= e.folgaFim; d++) m.set(d, { s: "Folga", src: x.src });
  });
  const dias: Calculo["dias"] = [];
  let ab = 0,
    dob = 0,
    tr = 0,
    sb = 0,
    fo = 0;
  for (let d = de; d <= ate; d++) {
    const v = m.get(d);
    if (!v) continue;
    dias.push([d, v.s, v.src]);
    if (v.s === "Folga") fo++;
    else if (v.s === "Translado") tr++;
    else if (v.s === "Stand-by") sb++;
    else {
      ab++;
      if (v.s === "Dobra") dob++;
    }
  }
  return { p, per, de, ate, dias, ab, dob, tr, sb, fo };
}

/** Linhas do histórico: todos (id "all") ou um colaborador com escala. */
export function dadosHistorico(S: Estado, id: string, de: number | null, ate: number): Calculo[] {
  return porNome(S.people).filter((p) => p.embark != null && (id === "all" || p.id == (id as unknown as number))).map((p) => calc(p, S.hist, de, ate));
}

/** Situação de um embarque na ficha do colaborador. */
export function situacaoPeriodo(x: Periodo, T: number): "Agendado" | "Translado" | "Stand-by" | "Embarcado" | "Folga" | "Concluído" {
  const e = etapasPeriodo(x);
  return T < e.ida ? "Agendado" : T < e.standBy ? "Translado" : T < e.ini ? "Stand-by" : T <= e.ultimoBordo ? "Embarcado" : T <= e.volta ? "Translado" : T <= e.folgaFim ? "Folga" : "Concluído";
}

/** Converte o formato antigo (barco em texto em `unit`) para a lista de barcos, como o protótipo. */
export function normalizar(S: Estado): Estado {
  if (!S.boats) {
    S.boats = [];
    const m: Record<string, number> = {};
    S.people.forEach((p) => {
      if (p.embark != null && p.unit) {
        if (!(p.unit in m)) {
          m[p.unit] = S.boats.length + 1;
          S.boats.push({ id: m[p.unit], name: p.unit, tipo: "", obs: "" });
        }
        if (p.boat == null) p.boat = m[p.unit];
      }
    });
  }
  return S;
}

/** Novo id: maior id + 1, ou o relógio (modo servidor, evita colisão entre usuários). */
export function novoId(a: { id: number }[], agora: number = Date.now()): number {
  const m = Math.max(0, ...a.map((x) => +x.id || 0)) + 1;
  return Math.max(m, agora);
}
