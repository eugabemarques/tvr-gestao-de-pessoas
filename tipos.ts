/**
 * Formato dos dados compartilhados (o mesmo JSON do protótipo e do servidor).
 * Datas são números de dias desde 01/01/1970 (UTC), como no protótipo.
 * Textos digitados pelo usuário (nomes, cargo, barco...) ficam gravados com
 * escape HTML, como o protótipo faz; para exibir, use `unesc`.
 */

export interface Documento {
  /** Campo da ficha a que o documento pertence (ex.: "RG / CPF / CNH"); ausente em "Outros documentos". */
  campo?: string;
  name: string;
  size?: number;
  /** Identificador do arquivo no servidor (`/api/arquivos/{fid}`). */
  fid?: string;
  /** Campos do modo local do protótipo, mantidos só para leitura de dados antigos. */
  key?: string;
  data?: string;
  fsOk?: number;
  virt?: boolean;
}

export type ChaveVacina = "cov" | "dt" | "fa";

export interface Pessoa {
  id: number;
  name: string;
  role: string;
  setor?: string;
  /** Projeto em que o colaborador está (id de `projects`; ausente = sem projeto). */
  proj?: number;
  /**
   * Inativo: do quadro de funcionários, mas fora dos projetos embarcados. Os cursos dele continuam na tela
   * Cursos, mas não são cobrados nos cartões do Painel. Ausente = ativo.
   */
  inativo?: boolean;
  /** Data de admissão (ausente nos cadastros anteriores a 29/12/2026, que são tratados como admitidos). */
  adm?: number;
  /**
   * Em pré-admissão: cadastrado, mas ainda não contratado (só vale sem data de admissão). Os itens "somente após
   * admissão" (o ASO) não são cobrados. Ausente = admitido.
   */
  pre?: boolean;
  boat?: number | null;
  embark?: number | null;
  dias?: number | null;
  dobra?: number;
  base?: number;
  /** Translado do embarque atual: dias de ida antes do embarque (ausente = 1) e de volta depois do último dia a bordo (ausente = 0). */
  ti?: number;
  tv?: number;
  /** Dias de stand-by do embarque atual: em terra entre o translado de ida e o embarque (ausente = 0). */
  sb?: number;
  fIni?: number | null;
  fFim?: number | null;
  docs?: Documento[];
  vac?: Partial<Record<ChaveVacina, number | null>>;
  rg?: string;
  cpf?: string;
  pass?: string;
  pis?: string;
  mae?: string;
  pai?: string;
  email?: string;
  cel?: string;
  cel2?: string;
  tit?: string;
  ctps?: string;
  escol?: string;
  ctf?: string;
  emerg?: string;
  rua?: string;
  num?: string;
  bairro?: string;
  cidade?: string;
  cep?: string;
  pasta?: string;
  /** Formato antigo: nome do barco em texto (convertido por `normalizar`). */
  unit?: string;
}

export interface Barco {
  id: number;
  name: string;
  tipo?: string;
  obs?: string;
}

/** Projeto (tela Projetos): a equipe são os colaboradores do setor que estão na escala de embarque. */
export interface Projeto {
  id: number;
  name: string;
  /** Chave do setor (ver SETORES). */
  setor: string;
  /** Projeto encerrado: some do painel (ausente = ativo). */
  enc?: boolean;
  obs?: string;
}

export interface Curso {
  pid: number;
  name: string;
  valid: number;
  /** Data do exame (Norueguês): a validade é calculada a partir dela. */
  exame?: number;
  /** Renovação em andamento: dia em que o curso ou exame novo está marcado (sai quando a validade nova é lançada). */
  renova?: number;
}

export interface Embarque {
  pid: number;
  ini: number;
  dias: number;
  dobra?: number;
  boat?: number | null;
  /** Dias de translado de ida antes do embarque (ausente = 1). */
  ti?: number;
  /** Dias de translado de volta depois do último dia a bordo (ausente = 0, volta no último dia). */
  tv?: number;
  /** Dias de stand-by entre o translado de ida e o embarque (ausente = 0): trabalhados, sem folga e fora da dobra. */
  sb?: number;
}

/**
 * Compensação de folga não gozada, registrada pelo RH: `dias` dias de folga a partir de `ini`, num período em que o
 * colaborador está "Aguardando embarque" (depois da folga). Chave: pid|ini.
 */
export interface Compensacao {
  pid: number;
  ini: number;
  dias: number;
  obs?: string;
}

export interface Estado {
  people: Pessoa[];
  boats: Barco[];
  /** Ausente nos dados gravados antes da tela Projetos. */
  projects?: Projeto[];
  courses: Curso[];
  hist: Embarque[];
  /** Compensações de folga não gozada (ausente nos dados gravados antes delas). */
  comp?: Compensacao[];
  resolved: string[];
  log: unknown[];
  [colecao: string]: unknown;
}

export const estadoVazio = (): Estado => ({ people: [], boats: [], courses: [], hist: [], resolved: [], log: [] });
