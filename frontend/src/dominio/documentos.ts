/** Documentos e cursos obrigatórios por setor, pendências e ficha do colaborador. */
import { fmt } from "./datas";
import { nomeBarco } from "./escala";
import { unesc } from "./texto";
import { ANOS_NORUEGUES, NORUEGUES } from "./validade";
import type { ChaveVacina, Documento, Estado, Pessoa } from "./tipos";

export const BASE = [
  "RG / CPF / CNH",
  "Certidão de Nascimento / Certidão de casamento",
  "Título de Eleitor",
  "CTPS física (e CTPS digital)",
  "Passaporte (se tiver)",
  "Nº do PIS",
  "Comprovante de Residência",
  "Comprovante de Escolaridade",
  "Comprovante de Vacinação (Covid 19, DT, Febre Amarela)",
];

export interface Setor {
  nome: string;
  escala: boolean;
  /** Pede as fichas internas da TOVERI (aba Docs Toveri). */
  toveri: boolean;
  /** Documentos da base que o setor não pede (o campo some da ficha). */
  semBase?: string[];
  docs: string[];
  /** Cursos da lista de escolha do setor (sem isto, a lista geral `CURSOS`). */
  cursos?: string[];
  /** Validade fixa em anos: a ficha pede a data do curso/exame e calcula a validade (editável). */
  anos?: Record<string, number>;
  /** Cursos opcionais que já aparecem na ficha (logo depois dos obrigatórios), sem contar como pendência. */
  opcionaisNaFicha?: string[];
  /** Tem escala de embarque, mas preenchê-la não é obrigatório (não vira pendência). */
  escalaOpcional?: boolean;
  /** Dados da ficha que o setor não cobra (ex.: "emerg" = contato de emergência). */
  dadosOpcionais?: string[];
}

/** Curso opcional da Manutenção Offshore (fica na lista, mas não é cobrado). */
export const RESGATE_LIDER = "Resgate em Altura - Líder";
/** Manutenção Offshore (12/2026): cursos e ASO com validade fixa em anos. */
const MANUT_ANOS: Record<string, number> = {
  [RESGATE_LIDER]: 2,
  "Resgate em Altura - Operador": 2,
  "NR 06": 1,
  "NR 20": 1,
  "NR 26": 1,
  "NR 33": 1,
  "NR 34 Inicial": 1,
  "NR 34 Máquinas Rotativas, Tratamento e Pintura": 1,
  "NR 35": 2,
  "FIT TEST": 1,
  ASO: 1,
};
const MANUT_CURSOS = Object.keys(MANUT_ANOS).filter((n) => n !== "ASO");

/** Cursos e documentos de embarque (Ambiental, QC e HSE). */
const EMBARQUE = ["CBSP", "THUET / BOSIET / FOET", "Norueguês / OEUK / ENG1", "Certificado PAM", "Work Citation"];
/**
 * QC e HSE (12/2026): iguais ao Ambiental, sem Docs Toveri, Título de Eleitor, CTPS, CTF Ibama e comprovante de residência
 * (nem endereço). A escala de embarque e o contato de emergência existem, mas não são obrigatórios.
 */
const QC_HSE = {
  escala: true,
  escalaOpcional: true,
  dadosOpcionais: ["emerg"],
  toveri: false,
  semBase: ["Título de Eleitor", "CTPS física (e CTPS digital)", "Comprovante de Residência"],
  docs: EMBARQUE,
};
/** Geólogos de Poço (12/2026): iguais a QC e HSE, sem o Norueguês (NMD) e sem as vacinas. */
const GEOLOGOS = {
  ...QC_HSE,
  semBase: [...QC_HSE.semBase, "Comprovante de Vacinação (Covid 19, DT, Febre Amarela)"],
  docs: EMBARQUE.filter((n) => n !== "Norueguês / OEUK / ENG1"),
};

export const SETORES: Record<string, Setor> = {
  administrativo: { nome: "Administrativo", escala: false, toveri: true, docs: [] },
  ambiental: {
    nome: "Ambiental",
    escala: true,
    toveri: true,
    docs: ["CTF Ibama (atualizado)", ...EMBARQUE],
  },
  manutencao: { nome: "Manutenção Offshore", escala: false, toveri: false, docs: [...MANUT_CURSOS, "ASO"], cursos: MANUT_CURSOS, anos: MANUT_ANOS, opcionaisNaFicha: [RESGATE_LIDER] },
  qc: { nome: "QC", ...QC_HSE },
  hse: { nome: "HSE", ...QC_HSE },
  geologos: { nome: "Geólogos de Poço", ...GEOLOGOS },
};

export const setor = (s: string | undefined | null): Setor | undefined => (s && Object.prototype.hasOwnProperty.call(SETORES, s) ? SETORES[s] : undefined);
export const nomeSetor = (s: string | undefined | null): string => setor(s)?.nome || "";
/** Filtro por setor das listas: "" = todos, "-" = sem setor, senão a chave do setor. */
export const doSetor = (filtro: string, p: { setor?: string }): boolean =>
  filtro === "" ? true : filtro === "-" ? !setor(p.setor) : (p.setor || "").trim() === filtro;
/** O setor cobra a escala de embarque (tem escala e ela não é opcional)? */
export const escalaObrigatoria = (s: string | undefined | null): boolean => !!setor(s)?.escala && !setor(s)?.escalaOpcional;
/** O setor cobra este dado da ficha? Sem setor escolhido, cobra. */
export const pedeDado = (s: string | undefined | null, k: string): boolean => !setor(s)?.dadosOpcionais?.includes(k);

/** Itens cobrados só depois da admissão: não valem para quem está em pré-admissão. */
export const SOMENTE_APOS_ADMISSAO = ["ASO"];

/**
 * Em pré-admissão: marcado na ficha e sem data de admissão. Sem a marca, o colaborador é tratado como admitido
 * (os cadastros anteriores a 29/12/2026 não têm data de admissão e continuam cobrados como antes).
 */
export const emPreAdmissao = (p: { pre?: boolean; adm?: number | null } | null | undefined): boolean => !!p?.pre && p.adm == null;

/**
 * Documentos do setor. O ASO é obrigatório em todos os setores (desde 29/12/2026), mas só depois da admissão:
 * `pre` (pré-admissão) tira os itens cobrados só depois da admissão.
 */
export function docsDo(s: string | undefined | null, pre = false): string[] {
  const x = setor(s);
  if (!x) return [];
  const l = BASE.filter((n) => !x.semBase?.includes(n)).concat(x.docs);
  return (l.includes("ASO") ? l : l.concat(["ASO"])).filter((n) => !pre || !SOMENTE_APOS_ADMISSAO.includes(n));
}

/** O setor pede este documento da base? Sem setor escolhido, todos os campos da base aparecem. */
export const pedeBase = (s: string | undefined | null, n: string): boolean => !setor(s)?.semBase?.includes(n);

/** Nomes dos setores com escala de embarque (ex.: "Ambiental, QC e HSE"). */
export function setoresComEscala(): string {
  const l = Object.values(SETORES).filter((x) => x.escala).map((x) => x.nome);
  return l.length > 1 ? l.slice(0, -1).join(", ") + " e " + l[l.length - 1] : l.join("");
}

export const VACDOC = "Comprovante de Vacinação (Covid 19, DT, Febre Amarela)";
export const VACS: [ChaveVacina, string][] = [
  ["cov", "Covid-19"],
  ["dt", "DT (difteria e tétano)"],
  ["fa", "Febre amarela"],
];

/** Fichas internas da TOVERI (aba "Docs Toveri"): só anexo, sem campos, opcionais; anexadas depois da contratação, nos setores com `toveri` (todos menos Manutenção Offshore). */
export const DOCS_TOVERI: string[] = ["Dados Pessoais", "Contato de Emergência", "Dados Bancários", "Autodeclaração de Raça", "Política de Drogas e Álcool"];
/** Campo de anexo de uma ficha da TOVERI (prefixado para não se confundir com os documentos do colaborador). */
export const campoToveri = (n: string): string => "Docs Toveri: " + n;
/** Fichas internas pedidas no setor (vazio para Manutenção Offshore ou sem setor). */
export const docsToveriDo = (s: string | undefined | null): string[] => (setor(s)?.toveri ? DOCS_TOVERI : []);

/** Documento anexado a um item; a vacinação conta com o arquivo único da seção Vacinas ou (fichas antigas) com os três comprovantes separados. */
export function docFor(docs: Documento[] | undefined, n: string): Documento | null | undefined {
  const d = (docs || []).find((x) => x.campo === n);
  if (d || n !== VACDOC) return d;
  return VACS.every((a) => (docs || []).some((x) => x.campo === "Vacina: " + a[1])) ? { name: "3 comprovantes na seção Vacinas", virt: true } : null;
}

/** Documentos que não são cobrados: passaporte, PIS, Certificado PAM (um diferencial), CTF Ibama e Resgate em Altura - Líder. */
export const opcDoc = (n: string): boolean => /se tiver/i.test(n) || n === "Nº do PIS" || n === "Certificado PAM" || n === "CTF Ibama (atualizado)" || n === RESGATE_LIDER;

export function pendDocs(p: Pick<Pessoa, "setor" | "docs" | "pre" | "adm">): string[] {
  return docsDo(p.setor, emPreAdmissao(p)).filter((n) => !opcDoc(n) && !docFor(p.docs, n));
}

/** Cursos e exames cobrados como documento (o certificado fica no campo com o próprio nome). */
export const CURSO_DOCS = ["CBSP", "THUET / BOSIET / FOET", "Norueguês / OEUK / ENG1", "Certificado PAM", ...MANUT_CURSOS, "ASO"];
export const reqCursos = (st: string, pre = false): string[] => docsDo(st, pre).filter((n) => CURSO_DOCS.includes(n) && !opcDoc(n));

/** Cursos da lista de escolha: [valor, rótulo]. */
export const CURSOS: [string, string][] = [
  ["CBSP", "CBSP"],
  ["THUET / BOSIET / FOET", "THUET / BOSIET / FOET"],
  ["Certificado PAM", "Certificado PAM"],
  ["MMO - Observação de Mamíferos Marinhos", "MMO - Observação de Mamíferos Marinhos"],
  ["MAP - Monitoramento Acústico Passivo", "MAP - Monitoramento Acústico Passivo"],
];

/** Cursos da lista de escolha do setor do colaborador. */
export const cursosDo = (st: string | undefined | null): [string, string][] => setor(st)?.cursos?.map((n): [string, string] => [n, n]) ?? CURSOS;

/** Validade fixa (anos) do curso/exame no setor, ou null quando a validade é digitada. O Norueguês vale 2 anos em qualquer setor. */
export const anosValidade = (nome: string, st: string | undefined | null): number | null =>
  nome === NORUEGUES ? ANOS_NORUEGUES : (setor(st)?.anos?.[/^ASO/i.test(nome) ? "ASO" : nome] ?? null);

/** Campo do documento (certificado) de um curso. */
export const curCampo = (n: string): string => (/^ASO/i.test(n) ? "ASO" : CURSO_DOCS.includes(n) ? n : "Curso: " + n);

export type SecaoFicha = "dados" | "cursos" | "vacinas";

/** Itens obrigatórios do setor e quantos faltam em cada seção da ficha. */
export function reqInfo(st: string, docs: Documento[], pre = false): { list: string[]; sec: Record<SecaoFicha, number> } {
  const sec: Record<SecaoFicha, number> = { dados: 0, cursos: 0, vacinas: 0 };
  if (!setor(st)) return { list: [], sec };
  const list = docsDo(st, pre).filter((n) => !opcDoc(n));
  list.filter((n) => !docFor(docs, n)).forEach((n) => sec[CURSO_DOCS.includes(n) ? "cursos" : n === VACDOC ? "vacinas" : "dados"]++);
  return { list, sec };
}

/** O campo de anexo `campo` é obrigatório para o setor? (vacinas contam pelo comprovante de vacinação). */
export function campoObrigatorio(list: string[], campo: string): boolean {
  const req = new Set(list);
  return req.has(campo) || (req.has(VACDOC) && /^Vacina: /.test(campo));
}

export interface LinhaCurso {
  name: string;
  valid: number | null;
  req?: boolean;
  /** Curso opcional que o setor já mostra na ficha (não é cobrado). */
  opc?: boolean;
  /** Data do exame (Norueguês). */
  exame?: number | null;
}

/** Mantém as linhas de cursos obrigatórios do setor no topo da lista da ficha. */
export function syncReqCur(ccur: LinhaCurso[], st: string, docs: Documento[], pre = false): LinhaCurso[] {
  const req = reqCursos(st, pre),
    opc = (setor(st)?.opcionaisNaFicha || []).filter((n) => !req.includes(n));
  // linhas automáticas (obrigatórias ou opcionais do setor) vazias saem quando o setor muda
  const out = ccur
    .filter((r) => !(r.req || r.opc) || req.includes(r.name) || opc.includes(r.name) || r.valid != null || docs.some((d) => d.campo === curCampo(r.name)))
    .map((r) => ({ ...r, req: req.includes(r.name), opc: opc.includes(r.name) }));
  // ordem: obrigatórias, opcionais do setor e depois as demais
  const auto = req.map((n) => ({ n, req: true })).concat(opc.map((n) => ({ n, req: false })));
  const topo = auto.map(({ n, req: rq }) => out.find((r) => r.name === n) ?? { name: n, valid: null, req: rq, opc: !rq });
  const todas = topo.concat(out.filter((r) => !auto.some((a) => a.n === r.name)));
  // o ASO fica sempre em primeiro
  return todas.filter((r) => /^ASO/i.test(r.name)).concat(todas.filter((r) => !/^ASO/i.test(r.name)));
}

/** Linhas da ficha do colaborador (pasta e Ficha.txt). Valores ainda com escape HTML. */
export function campos(S: Pick<Estado, "boats" | "projects">, p: Pessoa): [string, string | undefined][] {
  return [
    ["Nome completo", p.name],
    ["Setor", nomeSetor(p.setor)],
    ["Projeto", p.proj == null ? "" : (S.projects || []).find((x) => x.id == p.proj)?.name || ""],
    ["Cargo", p.role],
    ["Admissão", p.adm != null ? fmt(p.adm) : emPreAdmissao(p) ? "Em pré-admissão" : ""],
    ["Barco", nomeBarco(S, p.boat)],
    ["Férias", p.fIni != null ? fmt(p.fIni) + " a " + fmt(p.fFim as number) : ""],
    ["RG", p.rg],
    ["CPF", p.cpf],
    ["PIS", p.pis],
    ["Passaporte", p.pass],
    ["Nome da mãe", p.mae],
    ["Nome do pai", p.pai],
    ["E-mail", p.email],
    ["Celular", p.cel],
    ["Celular 2", p.cel2],
    ["Título de eleitor", p.tit],
    ["CTPS", p.ctps],
    ["Escolaridade", p.escol],
    ["CTF Ibama", p.ctf],
    ["Contato de emergência", p.emerg],
    ["Endereço", [p.rua && p.rua + (p.num ? ", " + p.num : ""), p.bairro, p.cidade, p.cep && "CEP " + p.cep].filter(Boolean).join(" - ")],
    ["Escala", p.embark == null ? "Sem escala" : p.dias + " dias a bordo e " + p.dias + " de folga"],
  ];
}

/** Conteúdo do arquivo ficha_<nome>.txt. */
export const fichaTexto = (S: Pick<Estado, "boats" | "projects">, p: Pessoa): string =>
  campos(S, p)
    .map((a) => a[0] + ": " + (unesc(a[1] || "") || "—"))
    .join("\n");

/** Tamanho máximo de cada arquivo anexado. */
export const MAXF = 20 * 1048576;
export const MAXT = "20 MB";
export const ACEITOS = ".pdf,.png,.jpg,.jpeg,.webp";

export const erroArq = (nome: string, e: unknown): string =>
  "“" + nome + "” " + (e instanceof Error && e.message === "grande" ? "passa de " + MAXT + " e não foi anexado." : "não pôde ser guardado neste navegador.");
