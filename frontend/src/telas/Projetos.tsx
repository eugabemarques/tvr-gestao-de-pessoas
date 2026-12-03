/** Projetos: cadastro e equipe de cada projeto hoje (colaboradores ligados ao projeto na ficha). */
import type { ReactNode } from "react";
import { useAcoes } from "../acoes";
import { subSituacao } from "../componentes/Comuns";
import { nomeSetor } from "../dominio/documentos";
import { equipeDoProjeto, projetosOrdenados, resumoEquipe, type Integrante } from "../dominio/projetos";
import { unesc } from "../dominio/texto";
import type { Projeto } from "../dominio/tipos";
import { T, useEstado } from "../loja";

export function Projetos({ oculto }: { oculto: boolean }) {
  const S = useEstado();
  const { abrirProjeto, abrirPasta } = useAcoes();

  const item = (x: Integrante, t: string) => (
    <div className="bi" key={x.p.id}>
      <button type="button" className="linkb" onClick={() => abrirPasta(x.p.id)}>
        {unesc(x.p.name)}
      </button>
      <span className="mute">{t}</span>
    </div>
  );
  const bloco = (tit: string, arr: ReactNode[]) =>
    arr.length ? (
      <>
        <h4>{tit}</h4>
        {arr}
      </>
    ) : null;
  const card = (pr: Projeto) => {
    const eq = equipeDoProjeto(S, pr, T);
    const r = resumoEquipe(eq);
    const de = (k: Integrante["z"]["k"][]) => eq.filter((x) => k.includes(x.z.k));
    return (
      <article className={"panel boat" + (pr.enc ? " enc" : "")} key={pr.id}>
        <div className="bh">
          <div>
            <h3>{unesc(pr.name)}</h3>
            <div className="mute">{[nomeSetor(pr.setor), pr.enc ? "Encerrado" : "Ativo", eq.length + (eq.length === 1 ? " colaborador" : " colaboradores")].join(" · ")}</div>
          </div>
          <button className="ghost" type="button" onClick={() => abrirProjeto(pr.id)}>
            Editar
          </button>
        </div>
        <div className="bcount">
          <b>{r.bordo}</b>
          <span>a bordo hoje</span>
        </div>
        {pr.obs ? (
          <p className="mute" style={{ margin: "0 0 6px" }}>
            {unesc(pr.obs)}
          </p>
        ) : null}
        {eq.length ? (
          <>
            {bloco("A bordo hoje", de(["emb"]).map((x) => item(x, subSituacao(x.z))))}
            {bloco("Em translado ou stand-by", de(["translado", "standby"]).map((x) => item(x, (x.z.k === "standby" ? "stand-by · " : "translado · ") + subSituacao(x.z))))}
            {bloco("De folga", de(["folga"]).map((x) => item(x, subSituacao(x.z))))}
            {bloco("De férias", de(["ferias"]).map((x) => item(x, subSituacao(x.z))))}
            {bloco("Sem escala de embarque", de(["none"]).map((x) => item(x, "")))}
          </>
        ) : (
          <p className="empty">Ninguém neste projeto ainda. Escolha o projeto na ficha do colaborador (Dados pessoais).</p>
        )}
      </article>
    );
  };
  const lista = projetosOrdenados(S);

  return (
    <>
      <div className="row bbar" hidden={oculto}>
        <p className="mute">Projetos ativos aparecem no Painel. Para pôr alguém num projeto, escolha o projeto na ficha do colaborador (Dados pessoais).</p>
        <button type="button" id="novopj" onClick={() => abrirProjeto(null)}>
          Novo projeto
        </button>
      </div>
      <div className="boats" id="projetos" hidden={oculto}>
        {lista.length ? lista.map(card) : <p className="empty">Nenhum projeto cadastrado.</p>}
      </div>
    </>
  );
}
