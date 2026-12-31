/**
 * Projetos: cada projeto pertence a um setor; a equipe do projeto são os colaboradores ligados a ele
 * na ficha (campo Projeto, em Dados pessoais), com a situação de hoje na escala de embarque.
 */
import { setor } from "./documentos";
import { novoId, situacao, type Situacao } from "./escala";
import { compararNomes, esc, porNome, unesc } from "./texto";
import type { Estado, Pessoa, Projeto } from "./tipos";

export interface FormProjeto {
  nome: string;
  setor: string;
  ativo: boolean;
  obs: string;
}

export const projeto = (S: Pick<Estado, "projects">, id: number | null | undefined): Projeto | null =>
  id == null ? null : (S.projects || []).find((p) => p.id == id) || null;

/** Projetos ativos (não encerrados), em ordem alfabética. */
export const projetosAtivos = (S: Pick<Estado, "projects">): Projeto[] => porNome(S.projects).filter((p) => !p.enc);

/** Todos os projetos: ativos primeiro, depois os encerrados, cada grupo em ordem alfabética. */
export const projetosOrdenados = (S: Pick<Estado, "projects">): Projeto[] => porNome(S.projects).sort((a, b) => +!!a.enc - +!!b.enc);

// ordem da lista da equipe: a bordo, em translado ou stand-by, de folga, aguardando embarque e de férias
const ORDEM: Record<Situacao["k"], number> = { emb: 0, translado: 1, standby: 1, folga: 2, compensa: 2, aguardando: 3, ferias: 4, none: 5 };

export interface Integrante {
  p: Pessoa;
  z: Situacao;
}

/** Equipe do projeto hoje: colaboradores ligados ao projeto na ficha (a bordo, translado, stand-by, folga, aguardando, férias; sem escala por último). */
export function equipeDoProjeto(S: Pick<Estado, "people" | "boats" | "hist" | "comp">, pr: Projeto, T: number): Integrante[] {
  return S.people
    .filter((p) => p.proj != null && p.proj == pr.id)
    .map((p) => ({ p, z: situacao(S, p, T) }))
    .sort((a, b) => ORDEM[a.z.k] - ORDEM[b.z.k] || compararNomes(a.p.name, b.p.name));
}

export type GrupoEquipe = "bordo" | "translado" | "folga" | "aguardando" | "ferias" | "semEscala";
const GRUPO: Record<Situacao["k"], GrupoEquipe> = { emb: "bordo", translado: "translado", standby: "translado", folga: "folga", compensa: "folga", aguardando: "aguardando", ferias: "ferias", none: "semEscala" };
/** Grupo da equipe em que a situação entra (translado e stand-by ficam juntos). */
export const grupoDe = (z: Situacao): GrupoEquipe => GRUPO[z.k];

/** Contagem da equipe por situação (para o resumo do projeto). */
export function resumoEquipe(eq: Integrante[]): Record<GrupoEquipe, number> {
  const r: Record<GrupoEquipe, number> = { bordo: 0, translado: 0, folga: 0, aguardando: 0, ferias: 0, semEscala: 0 };
  eq.forEach((x) => r[grupoDe(x.z)]++);
  return r;
}

export function validarProjeto(S: Estado, pedit: number | null, f: FormProjeto): { campo: string; erro: string } | null {
  const n = f.nome.trim();
  if (!n) return { campo: "pjnome", erro: "Informe o nome do projeto." };
  if ((S.projects || []).some((p) => p.id !== pedit && unesc(p.name).toLowerCase() === n.toLowerCase())) return { campo: "pjnome", erro: "Já existe um projeto com esse nome." };
  if (!setor(f.setor)) return { campo: "pjsetor", erro: "Escolha o setor do projeto." };
  return null;
}

export function salvarProjeto(S: Estado, pedit: number | null, f: FormProjeto, agora: number = Date.now()): void {
  const d: Omit<Projeto, "id"> = { name: esc(f.nome.trim()), setor: f.setor };
  if (!f.ativo) d.enc = true;
  if (f.obs.trim()) d.obs = esc(f.obs.trim());
  S.projects = S.projects || [];
  const i = pedit == null ? -1 : S.projects.findIndex((p) => p.id === pedit);
  if (i >= 0) S.projects[i] = { id: S.projects[i].id, ...d };
  else S.projects.push({ id: novoId(S.projects, agora), ...d });
}

/** Projetos que podem ser escolhidos na ficha: os ativos do setor e o atual do colaborador (mesmo encerrado). */
export const projetosDoSetor = (S: Pick<Estado, "projects">, st: string, atual?: number | null): Projeto[] =>
  st ? porNome(S.projects).filter((p) => p.setor === st && (!p.enc || p.id == atual)) : [];

/** Quem pode entrar no projeto: colaboradores ativos do mesmo setor que ainda não estão nele (a mesma regra da ficha). */
export const candidatosAoProjeto = (S: Pick<Estado, "people">, pr: Projeto): Pessoa[] =>
  porNome(S.people).filter((p) => (p.setor || "").trim() === pr.setor && !p.inativo && p.proj != pr.id);

/** Põe várias pessoas num projeto (null = tira do projeto). Muda o estado recebido. */
export function mudarProjeto(S: Estado, mudancas: { pid: number; proj: number | null }[]): void {
  mudancas.forEach(({ pid, proj }) => {
    const p = S.people.find((x) => x.id === pid);
    if (!p) return;
    if (proj == null) delete p.proj;
    else p.proj = proj;
  });
}

/** Quantos colaboradores estão ligados ao projeto (aviso ao remover). */
export const ligadosAoProjeto = (S: Pick<Estado, "people">, id: number): number => S.people.filter((p) => p.proj == id).length;

/**
 * Remove só o projeto: os cadastros dos colaboradores não são alterados. Quem estava nele passa a
 * aparecer sem projeto (o vínculo antigo é ignorado em todas as telas, já que o projeto não existe mais).
 */
export function removerProjeto(S: Estado, id: number): void {
  S.projects = (S.projects || []).filter((p) => p.id !== id);
}
