/** Ações que abrem os diálogos, disponíveis para todas as telas. */
import { createContext, useContext } from "react";

export interface Acoes {
  abrirPasta(id: number): void;
  abrirColab(id?: number | null): void;
  abrirBarco(id?: number | null): void;
  abrirProjeto(id?: number | null): void;
  /** `chave` = "pid|nome" do curso em edição, ou null para novo. Tipo: curso, ASO ou Norueguês. */
  abrirCurso(chave: string | null, tipo: "c" | "a" | "n"): void;
  abrirDobra(id: number): void;
  /** Embarques concluídos: decidir quem vai dobrar. */
  abrirConclusao(): void;
  info(titulo: string, texto: string): void;
}

export const AcoesCtx = createContext<Acoes | null>(null);

export function useAcoes(): Acoes {
  const a = useContext(AcoesCtx);
  if (!a) throw new Error("AcoesCtx ausente");
  return a;
}
