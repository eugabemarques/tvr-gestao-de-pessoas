/** Chamadas ao servidor (mesmo protocolo do servidor Python de referência). */
import { MAXF } from "../dominio/documentos";
import type { CamposIA } from "../dominio/leitura";
import type { Documento, Estado } from "../dominio/tipos";

export const URL_LOGIN = "/entrar";
export const URL_LOGOUT = "/auth/sair";

export class SessaoExpirada extends Error {
  constructor() {
    super("sessao");
  }
}

/** Usuário autenticado, mas sem acesso liberado (403). */
export class AcessoNegado extends Error {
  constructor() {
    super("acesso");
  }
}

/** Redireciona para o login da Microsoft (feito pelo back end em /entrar). */
export function irParaLogin(): void {
  location.href = URL_LOGIN;
}

export interface Usuario {
  login: string;
  nome: string;
  admin: boolean;
  /** Corrige ou apaga embarques já registrados (lista própria no servidor). */
  corrigeEmbarques?: boolean;
}

export interface RespostaEstado {
  versao: number;
  dados: Estado | null;
  /** Alterações descartadas pelo servidor (exclusão ou correção de embarque antigo sem Acesso total). */
  bloqueado?: number;
}

export async function api<T>(url: string, op: { method?: string; body?: unknown } = {}): Promise<T> {
  const method = op.method || "GET";
  const h: Record<string, string> = { "X-Toveri": "1" };
  let body: BodyInit | undefined;
  if (op.body instanceof FormData) body = op.body;
  else if (op.body !== undefined) {
    h["Content-Type"] = "application/json";
    body = JSON.stringify(op.body);
  }
  const r = await fetch(url, { method, headers: h, body, credentials: "same-origin" });
  if (r.status === 401) {
    irParaLogin();
    throw new SessaoExpirada();
  }
  if (r.status === 403) throw new AcessoNegado();
  if (!r.ok) {
    const j = (await r.json().catch(() => ({}))) as { detail?: string; erro?: string; title?: string };
    throw new Error(j.detail || j.erro || "Erro " + r.status);
  }
  return (await r.json()) as T;
}

export const obterUsuario = () => api<Usuario>("/api/me");
export const obterEstado = () => api<RespostaEstado>("/api/estado");
export const obterVersao = () => api<{ versao: number }>("/api/estado/versao");
export const enviarPatch = (patch: unknown[]) => api<RespostaEstado>("/api/estado/patch", { method: "POST", body: { patch } });

/** Campos que a leitura com IA devolve ("" quando o documento não traz). */
export type RespostaIA = CamposIA;

/**
 * Lê o documento com IA no servidor (/api/ler-documento). Devolve null quando a leitura com IA não está
 * configurada (a tela usa o leitor do navegador); lança erro em qualquer outra falha.
 */
export async function lerComIA(campo: string, f: File): Promise<RespostaIA | null> {
  const fd = new FormData();
  fd.append("arquivo", f);
  fd.append("campo", campo);
  const r = await fetch("/api/ler-documento", { method: "POST", headers: { "X-Toveri": "1" }, body: fd, credentials: "same-origin" });
  if (r.status === 401) {
    irParaLogin();
    throw new SessaoExpirada();
  }
  if (r.status === 503) return null;
  if (!r.ok) throw new Error("Leitura com IA: erro " + r.status);
  return (await r.json()) as RespostaIA;
}

/** Envia um arquivo (até 20 MB) e devolve o documento com `fid`. */
export async function guardar(f: File): Promise<Documento> {
  if (f.size > MAXF) throw new Error("grande");
  const fd = new FormData();
  fd.append("arquivo", f);
  const r = await api<{ fid: string; name: string; size: number }>("/api/arquivos", { method: "POST", body: fd });
  return { name: r.name, size: r.size, fid: r.fid };
}

/** Baixa o conteúdo de um documento guardado no servidor. */
export async function blobDoc(d: Documento): Promise<Blob | null> {
  if (!d.fid) return null;
  try {
    const r = await fetch("/api/arquivos/" + encodeURIComponent(d.fid), { credentials: "same-origin" });
    if (r.status === 401) {
      irParaLogin();
      return null;
    }
    return r.ok ? await r.blob() : null;
  } catch {
    return null;
  }
}

/** Download normal do navegador (Blob + <a download>). */
export function baixar(filename: string, data: Blob | string, aoFalhar?: () => void): void {
  try {
    const b = data instanceof Blob ? data : new Blob([data], { type: "text/plain;charset=utf-8" }),
      u = URL.createObjectURL(b),
      a = document.createElement("a");
    a.href = u;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    // libera a memória só depois: arquivos maiores (ex.: dossiê) ainda estão sendo gravados após 1 s
    setTimeout(() => URL.revokeObjectURL(u), 60000);
  } catch {
    aoFalhar?.();
  }
}

/** Avisos de vencimento por e-mail (só Acesso total). */
export interface DestinatariosAvisos {
  todos: string[];
  setores: Record<string, string[]>;
}
export type PreviaAvisos = { para: string; itens: { colaborador: string; setor: string; curso: string; validade: string; situacao: string }[] }[];
export interface ConfigAvisosEmail {
  /** Caixa que envia; null = envio desligado no servidor (só prévia). */
  remetente: string | null;
  hora: number;
  dominio: string;
  destinatarios: DestinatariosAvisos;
  hoje: string;
  /** Hoje é segunda-feira (dia do resumo semanal)? */
  hojeSegunda: boolean;
  /** O que sai hoje: o resumo (segunda) ou o alerta "Vence hoje" (outros dias). */
  previa: PreviaAvisos;
  /** Data da próxima segunda-feira (hoje, se for segunda) e o resumo dela com os dados de agora. */
  semanal: string;
  previaSemanal: PreviaAvisos;
  envios: { dia: string; para: string; itens: number; situacao: string; erro: string | null }[];
}
export const obterAvisosEmail = () => api<ConfigAvisosEmail>("/api/avisos-email");
export const salvarAvisosEmail = (d: DestinatariosAvisos) => api<{ destinatarios: DestinatariosAvisos }>("/api/avisos-email", { method: "PUT", body: d });
export const testarAvisosEmail = () => api<{ enviado: string; itens: number }>("/api/avisos-email/teste", { method: "POST" });
/** Reserva do envio automático: manda agora o resumo semanal para todos os destinatários. */
export const enviarAvisosAgora = () =>
  api<{ enviados: number; itens: number; falhas: { para: string; erro: string }[] }>("/api/avisos-email/enviar-agora", { method: "POST" });

/** Comunicados do Portal TOVERI (tela Comunicados, só Acesso total). Mesmo formato que o portal usa nos avisos. */
export interface Comunicado {
  id: string;
  tipo: "aviso" | "aniversario";
  titulo: string;
  texto: string;
  categoria: string;
  fixado: boolean;
  /** Aviso: data e hora ISO (UTC). Aniversário: só a data (aaaa-mm-dd). */
  publicar: string;
  /** Só a data (aaaa-mm-dd) em que o aviso sai do ar, ou "". */
  expira: string;
  nome: string;
  setor: string;
  anual: boolean;
  autor: string;
}
export interface ComunicadoAdmin {
  comunicado: Comunicado;
  /** Aviso: "agendado", "no ar" ou "expirado". Aniversário: "hoje", "agendado" ou "passou". */
  situacao: string;
  ciencias: number;
  criadoPor: string;
  criadoEm: string;
  atualizadoPor: string | null;
  atualizadoEm: string | null;
}
export interface EntradaComunicado {
  tipo: "aviso" | "aniversario";
  titulo: string;
  texto: string;
  categoria: string;
  fixado: boolean;
  /** Aviso: ISO (vazio = agora). Aniversário: aaaa-mm-dd. */
  publicar: string;
  expira: string;
  nome: string;
  setor: string;
  anual: boolean;
}
export interface CienciaComunicado {
  nome: string;
  email: string;
  quando: string;
}
export const listarComunicados = () => api<{ comunicados: ComunicadoAdmin[] }>("/api/comunicados");
export const criarComunicado = (e: EntradaComunicado) => api<{ comunicado: Comunicado }>("/api/comunicados", { method: "POST", body: e });
export const editarComunicado = (id: string, e: EntradaComunicado) => api<{ comunicado: Comunicado }>("/api/comunicados/" + encodeURIComponent(id), { method: "PUT", body: e });
export const excluirComunicado = (id: string) => api<{ ok: boolean }>("/api/comunicados/" + encodeURIComponent(id), { method: "DELETE" });
export const cienciasComunicado = (id: string) => api<{ comunicado: Comunicado; ciencias: CienciaComunicado[] }>("/api/comunicados/" + encodeURIComponent(id) + "/ciencias");
