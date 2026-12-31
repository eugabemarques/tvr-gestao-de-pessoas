/** Validações e gravações dos cadastros (colaborador, barco, curso/ASO, avisos). */
import { diaIso, toDay } from "./datas";
import { barco, diasIda, diasStandBy, diasVolta, erroIda, erroTranslado, etapas, idaDasDatas, novoId, pessoa, semStandByZero, TI_PADRAO, TV_PADRAO } from "./escala";
import { curCampo, emPreAdmissao, escalaObrigatoria, pedeBase, pedeDado, setor, VACS, type LinhaCurso } from "./documentos";
import { projeto } from "./projetos";
import { esc, unesc } from "./texto";
import type { ChaveVacina, Documento, Embarque, Estado, Pessoa } from "./tipos";

/* ---------------- colaborador ---------------- */

export interface FormColab {
  nome: string;
  rg: string;
  cpf: string;
  pis: string;
  pass: string;
  mae: string;
  pai: string;
  email: string;
  cel: string;
  cel2: string;
  cargo: string;
  emerg: string;
  rua: string;
  num: string;
  bairro: string;
  cidade: string;
  cep: string;
  setor: string;
  /** Data de admissão ("" = sem data). */
  adm: string;
  /** Em pré-admissão (ainda não contratado; só vale sem data de admissão). */
  pre: boolean;
  /** Id do projeto ("" ou ausente = sem projeto). */
  proj?: string;
  tit: string;
  ctps: string;
  escol: string;
  ctf: string;
  barco: string;
  data: string;
  dias: string;
  /** Datas do translado de ida e de volta ("" = padrão: dia anterior ao embarque / último dia a bordo). */
  ida: string;
  volta: string;
  /** Dias de stand-by entre o translado de ida e o embarque ("" ou ausente = 0). */
  sb?: string;
  fi: string;
  ff: string;
  vac: Record<ChaveVacina, string>;
}

/** Campos de texto: [campo do formulário, campo gravado]. */
const TEXTOS: [keyof FormColab, keyof Pessoa][] = [
  ["tit", "tit"],
  ["ctps", "ctps"],
  ["escol", "escol"],
  ["ctf", "ctf"],
  ["cel2", "cel2"],
  ["rg", "rg"],
  ["cpf", "cpf"],
  ["pass", "pass"],
  ["pis", "pis"],
  ["mae", "mae"],
  ["pai", "pai"],
  ["email", "email"],
  ["cel", "cel"],
  ["emerg", "emerg"],
  ["rua", "rua"],
  ["num", "num"],
  ["bairro", "bairro"],
  ["cidade", "cidade"],
  ["cep", "cep"],
];


/** Preenche o formulário da ficha (vazio para novo colaborador). */
export function formDe(S: Estado, p: Pessoa | null | undefined): FormColab {
  const f: FormColab = {
    nome: p ? unesc(p.name) : "",
    cargo: p ? unesc(p.role) : "",
    setor: (p && p.setor) || "",
    adm: p && p.adm != null ? diaIso(p.adm) : "",
    pre: emPreAdmissao(p),
    proj: p && p.proj != null && projeto(S, p.proj) ? String(p.proj) : "",
    barco: p && barco(S, p.boat) ? String(p.boat) : "",
    data: p && p.embark != null ? diaIso(p.embark) : "",
    dias: String(p && p.dias ? p.dias : 42),
    // só mostra a data quando é diferente do padrão
    ida: p && p.embark != null && p.ti != null && p.ti !== TI_PADRAO ? diaIso(p.embark - diasStandBy(p) - p.ti) : "",
    sb: String(p && p.embark != null ? diasStandBy(p) : 0),
    volta: p && p.embark != null && p.tv != null && p.tv !== TV_PADRAO ? diaIso(p.embark + (p.dias || 0) + (p.dobra || 0) - 1 + p.tv) : "",
    fi: p ? diaIso(p.fIni) : "",
    ff: p ? diaIso(p.fFim) : "",
    vac: { cov: "", dt: "", fa: "" },
  } as FormColab;
  for (const [k, pk] of TEXTOS) (f as unknown as Record<string, string>)[k] = p && p[pk] ? unesc(p[pk]) : "";
  VACS.forEach(([k]) => {
    const x = p && p.vac && p.vac[k];
    f.vac[k] = x != null ? diaIso(x) : "";
  });
  return f;
}

/** Dias de translado de ida informados na ficha (padrão se a data estiver vazia). */
const translIda = (f: FormColab): number => (f.data ? idaDasDatas(toDay(f.data), f.ida ? toDay(f.ida) : null, standByForm(f)) : TI_PADRAO);
/** Dias de stand-by informados na ficha (vazio = 0). */
export const standByForm = (f: FormColab): number => (f.sb == null || f.sb.trim() === "" ? 0 : Number(f.sb));
/** Dias de translado de volta: data informada menos o último dia a bordo (com a dobra que continua valendo). */
const translVolta = (f: FormColab, dobra: number): number =>
  f.data && f.volta ? toDay(f.volta) - (toDay(f.data) + (parseInt(f.dias) || 0) + dobra - 1) : TV_PADRAO;

export interface ErroForm {
  /** id do elemento a focar (como no protótipo: cnome, ccpf...). */
  campo: string;
  msg: string;
}

/**
 * Validações que impedem salvar a ficha. Só o nome é obrigatório: os demais campos podem ficar
 * em branco (cadastro incompleto) e só bloqueiam se preenchidos de forma errada.
 */
export function validarColab(f: FormColab, novo = false): ErroForm | null {
  const v = (x: string) => x.trim(),
    dg = (x: string) => v(x).replace(/\D/g, "");
  const erroI = f.data ? erroIda(translIda(f), standByForm(f)) : null,
    erroVolta = f.data && f.volta ? erroTranslado(TI_PADRAO, translVolta(f, 0)) : null;
  const checks: [string, boolean, string][] = [
    ["cnome", !!v(f.nome), "Informe o nome completo."],
    // colaborador novo: data de admissão ou pré-admissão (os cadastros antigos, sem nenhum dos dois, contam como admitidos)
    ["cadm", !novo || !!f.adm || f.pre, "Informe a data de admissão ou marque “Em pré-admissão”."],
    ["ccpf", !dg(f.cpf) || dg(f.cpf).length === 11, "O CPF precisa ter 11 números (ou deixe em branco)."],
    ["cpis", !dg(f.pis) || dg(f.pis).length === 11, "O PIS precisa ter 11 números (ou deixe em branco)."],
    ["cemail", !v(f.email) || /^\S+@\S+\.\S+$/.test(v(f.email)), "Informe um e-mail válido (ou deixe em branco)."],
    ["ccel", !dg(f.cel) || dg(f.cel).length >= 10, "Informe o celular com DDD (ou deixe em branco)."],
    ["ccep", !dg(f.cep) || dg(f.cep).length === 8, "O CEP precisa ter 8 números (ou deixe em branco)."],
    [standByForm(f) !== 0 && erroI && erroI.startsWith("Stand-by") ? "csb" : "cida", !erroI, erroI || ""],
    ["cvolta", !erroVolta, erroVolta || ""],
    ["cfi", !f.ff || !!f.fi, "Informe o início das férias."],
    ["cff", !f.fi || !!f.ff, "Informe o fim das férias."],
    ["cff", !f.fi || !f.ff || f.ff >= f.fi, "O fim das férias precisa ser depois do início."],
  ];
  const bad = checks.find((c) => !c[1]);
  return bad ? { campo: bad[0], msg: bad[2] } : null;
}

// e-mail é opcional (09/12/2026): não entra nas pendências; se preenchido, precisa ter formato válido
type DadosPendencia = Partial<Record<"rg" | "cpf" | "mae" | "cel" | "setor" | "emerg" | "rua" | "num" | "cep", string>> & { escalaOk: boolean };

function faltando(x: DadosPendencia): string[] {
  const tem = (s: string | undefined) => !!(s || "").trim();
  // setores sem comprovante de residência (QC e HSE) não pedem o endereço
  const end = pedeBase((x.setor || "").trim(), "Comprovante de Residência");
  const itens: [boolean, string][] = [
    [tem(x.rg), "RG"],
    [tem(x.cpf), "CPF"],
    [tem(x.mae), "nome da mãe"],
    [tem(x.cel), "celular"],
    [tem(x.setor), "setor"],
    [!pedeDado((x.setor || "").trim(), "emerg") || tem(x.emerg), "contato de emergência"],
    [!end || tem(x.rua), "rua"],
    [!end || tem(x.num), "número do endereço"],
    [!end || tem(x.cep), "CEP"],
    [x.escalaOk, "escala de embarque"],
  ];
  return itens.filter((i) => !i[0]).map((i) => i[1]);
}

/** Informações que ficaram faltando na ficha (não impedem salvar; servem para avisar o RH). */
export function pendenciasColab(f: FormColab): string[] {
  // a escala só vira pendência nos setores que a cobram (Ambiental); em QC, HSE e Geólogos de Poço ela é opcional
  const amb = escalaObrigatoria(f.setor.trim()),
    n = parseInt(f.dias) || 0;
  return faltando({ ...f, escalaOk: !amb || (!!f.data && n >= 1) });
}

/** O que falta no cadastro gravado de um colaborador. */
export function pendenciasPessoa(p: Pessoa): string[] {
  return faltando({ ...p, escalaOk: !escalaObrigatoria(p.setor) || p.embark != null });
}

/** Colaboradores com cadastro incompleto (avisos do sino), em ordem alfabética. */
export function cadastrosIncompletos(S: Estado): { pessoa: Pessoa; falta: string[] }[] {
  return S.people
    .map((p) => ({ pessoa: p, falta: pendenciasPessoa(p) }))
    .filter((x) => x.falta.length > 0)
    .sort((a, b) => unesc(a.pessoa.name).localeCompare(unesc(b.pessoa.name), "pt-BR"));
}

/** Tira da ficha as linhas de curso em branco (sem curso escolhido). */
export function cursosPreenchidos(ccur: LinhaCurso[]): LinhaCurso[] {
  return ccur.filter((r) => !!r.name);
}

/** Linhas de curso incompletas: devolve o índice e a mensagem. */
export function validarCursosFicha(ccur: LinhaCurso[]): { i: number; msg: string; semNome: boolean } | null {
  // linhas automáticas do setor (obrigatórias ou opcionais) podem ficar em branco
  const ci = ccur.findIndex((r) => !r.name || (r.valid == null && !r.req && !r.opc));
  if (ci < 0) return null;
  const semNome = !ccur[ci].name;
  return { i: ci, semNome, msg: semNome ? "Escolha o curso na linha " + (ci + 1) + " ou remova a linha." : "Informe a validade de " + ccur[ci].name + "." };
}

/** Grava o colaborador (novo ou edição) e os cursos da ficha. Muda o estado e devolve a pessoa. */
export function salvarColab(S: Estado, cedit: number | null, f: FormColab, docs: Documento[], ccur: LinhaCurso[], agora: number = Date.now()): Pessoa {
  const v = (x: string) => x.trim();
  const amb = !!setor(v(f.setor))?.escala,
    n = parseInt(f.dias) || 0;
  const hasEsc = amb && !!f.data && n >= 1;
  const d: Omit<Pessoa, "id"> = {
    name: esc(v(f.nome)),
    rg: esc(v(f.rg)),
    cpf: esc(v(f.cpf)),
    pass: esc(v(f.pass)),
    pis: esc(v(f.pis)),
    mae: esc(v(f.mae)),
    pai: esc(v(f.pai)),
    email: esc(v(f.email)),
    cel: esc(v(f.cel)),
    cel2: esc(v(f.cel2)),
    tit: esc(v(f.tit)),
    ctps: esc(v(f.ctps)),
    escol: esc(v(f.escol)),
    ctf: esc(v(f.ctf)),
    vac: Object.fromEntries(VACS.map(([k]) => [k, f.vac[k] ? toDay(f.vac[k]) : null])),
    setor: v(f.setor),
    adm: f.adm ? toDay(f.adm) : undefined,
    pre: f.pre && !f.adm ? true : undefined,
    emerg: esc(v(f.emerg)),
    rua: esc(v(f.rua)),
    num: esc(v(f.num)),
    bairro: esc(v(f.bairro)),
    cidade: esc(v(f.cidade)),
    cep: esc(v(f.cep)),
    role: esc(v(f.cargo)),
    boat: amb && f.barco ? +f.barco : null,
    fIni: f.fi ? toDay(f.fi) : null,
    fFim: f.ff ? toDay(f.ff) : null,
    embark: hasEsc ? toDay(f.data) : null,
    dias: hasEsc ? n : null,
    docs,
  };
  let p: Pessoa;
  // embarque atual antes da edição (para levar a mudança de data ao histórico)
  let anterior: { ini: number; volta: number } | null = null;
  if (cedit) {
    p = pessoa(S, cedit) as Pessoa;
    if (p.embark != null) anterior = { ini: p.embark, volta: etapas(p.embark, (p.dias || 0) + (p.dobra || 0), diasIda(p), diasVolta(p)).volta };
    if (p.embark !== d.embark || p.dias !== d.dias) p.dobra = 0;
    Object.assign(p, d);
  } else {
    const nid = novoId(S.people, agora);
    p = { id: nid, ...d, dobra: 0, base: d.dias || 42 };
    S.people.push(p);
  }
  // projeto: só vale um projeto do mesmo setor do colaborador
  const pj = f.proj ? projeto(S, +f.proj) : null;
  if (pj && pj.setor === d.setor) p.proj = pj.id;
  else delete p.proj;
  // translado do embarque atual (a volta conta a partir do último dia a bordo, com a dobra que continua valendo)
  if (hasEsc) {
    p.ti = translIda(f);
    p.tv = translVolta(f, p.dobra || 0);
    semStandByZero(p, standByForm(f));
  } else {
    delete p.ti;
    delete p.tv;
    delete p.sb;
  }
  if (d.embark != null) {
    S.hist = S.hist || [];
    const novo = semStandByZero({ pid: p.id, ini: d.embark, dias: d.dias as number, dobra: p.dobra || 0, boat: d.boat, ti: p.ti, tv: p.tv } as Embarque, diasStandBy(p));
    const h = S.hist.find((x) => x.pid === p.id && x.ini === d.embark);
    const atual = anterior ? S.hist.find((x) => x.pid === p.id && x.ini === anterior!.ini) : undefined;
    if (h) {
      // mesma data: atualiza dias, barco e translado do embarque registrado
      semStandByZero(Object.assign(h, { dias: novo.dias, dobra: novo.dobra, boat: novo.boat, ti: novo.ti, tv: novo.tv }), diasStandBy(novo));
    } else if (atual && anterior && d.embark <= anterior.volta) {
      // nova data dentro do embarque atual (até o translado de volta): é uma correção dele
      semStandByZero(Object.assign(atual, novo), diasStandBy(novo));
    } else {
      // primeiro embarque, ou nova data depois do fim do atual: novo embarque (o anterior fica no histórico)
      S.hist.push(novo);
    }
  }
  const pf = p.id;
  S.courses = S.courses
    .filter((c) => c.pid != pf)
    .concat(ccur.filter((r) => r.valid != null).map((r) => ({ pid: pf, name: r.name, valid: r.valid as number, ...(r.exame != null ? { exame: r.exame } : {}) })));
  return p;
}

/** Inativa ou reativa o colaborador (muda o estado). Devolve a pessoa ou undefined se não existir. */
export function alternarInativo(S: Estado, id: number): Pessoa | undefined {
  const p = pessoa(S, id);
  if (!p) return undefined;
  if (p.inativo) delete p.inativo;
  else p.inativo = true;
  return p;
}

export function removerColab(S: Estado, id: number): void {
  S.people = S.people.filter((p) => p.id != id);
  S.courses = S.courses.filter((c) => c.pid != id);
}

/* ---------------- barco ---------------- */

export interface FormBarco {
  nome: string;
  tipo: string;
  obs: string;
}

export function validarBarco(S: Estado, bedit: number | null, f: FormBarco): string | null {
  const n = f.nome.trim();
  if (!n) return "Informe o nome do barco.";
  if ((S.boats || []).some((b) => b.id !== bedit && unesc(b.name).toLowerCase() === n.toLowerCase())) return "Já existe um barco com esse nome.";
  return null;
}

export function salvarBarco(S: Estado, bedit: number | null, f: FormBarco, agora: number = Date.now()): void {
  const d = { name: esc(f.nome.trim()), tipo: esc(f.tipo.trim()), obs: esc(f.obs.trim()) };
  S.boats = S.boats || [];
  const b = bedit ? barco(S, bedit) : null;
  if (b) Object.assign(b, d);
  else S.boats.push({ id: novoId(S.boats, agora), ...d });
}

/** Quantos tripulantes ficarão sem barco ao remover. */
export const tripulantesDoBarco = (S: Estado, id: number): number => S.people.filter((p) => p.boat == id).length;

export const avisoRemoverBarco = (k: number): string => (k ? k + (k > 1 ? " tripulantes ficarão" : " tripulante ficará") + " sem barco definido." : "");

export function removerBarco(S: Estado, id: number): void {
  S.people.forEach((p) => {
    if (p.boat == id) p.boat = null;
  });
  S.boats = S.boats.filter((b) => b.id !== id);
}

/* ---------------- curso / ASO ---------------- */

/** Validação do diálogo de curso; devolve a mensagem de erro. */
export function validarCurso(S: Estado, novo: boolean, aso: boolean, nome: string, pid: number, validade: string): string | null {
  if (!nome) return aso ? "Informe o nome." : "Escolha o curso.";
  if (novo && !aso && S.courses.some((x) => x.pid == pid && x.name === nome)) return "Este colaborador já tem esse curso cadastrado. Use “Editar” para atualizar a validade.";
  if (!validade) return "Informe a validade.";
  return null;
}

/**
 * Grava o curso. `chaveOriginal` (pid|nome) identifica o curso em edição.
 * O documento anexado substitui o anterior do mesmo campo.
 */
export function salvarCurso(S: Estado, chaveOriginal: string | null, pid: number, nome: string, valid: number, doc: Documento | null, exame: number | null = null): void {
  const c = chaveOriginal == null ? null : S.courses.find((x) => x.pid + "|" + x.name === chaveOriginal) || null;
  const p = pessoa(S, c ? c.pid : pid);
  if (c) {
    // validade nova lançada: a renovação marcada está concluída
    if (valid > c.valid) delete c.renova;
    c.name = nome;
    c.valid = valid;
    if (exame != null) c.exame = exame;
    else delete c.exame;
  } else S.courses.push({ pid: (p ? p.id : pid) as number, name: nome, valid, ...(exame != null ? { exame } : {}) });
  if (doc && p) {
    const campo = curCampo(nome);
    p.docs = (p.docs || []).filter((d) => d.campo !== campo).concat([{ campo, ...doc }]);
  }
}

/** Marca (ou tira, com null) a data da renovação de um curso ou exame. */
export function marcarRenovacao(S: Estado, chave: string, dia: number | null): void {
  const c = S.courses.find((x) => x.pid + "|" + x.name === chave);
  if (!c) return;
  if (dia == null) delete c.renova;
  else c.renova = dia;
}

export function removerCurso(S: Estado, chave: string): void {
  const i = S.courses.findIndex((x) => x.pid + "|" + x.name === chave);
  if (i >= 0) S.courses.splice(i, 1);
}

/* ---------------- avisos ---------------- */

export function marcarResolvido(S: Estado, key: string, resolvido: boolean): void {
  S.resolved = S.resolved || [];
  if (resolvido) S.resolved.push(key);
  else S.resolved = S.resolved.filter((k) => k !== key);
}
